"""Matched video/audio ablations for the variable-timing synthetic benchmark."""
import time

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from eval.review_io import load_v0, output, write_json
from models.review_robust import rerender, video_features
from models.review_supervised import TemporalRegressor
from models.robustness_train import BATCH, EPOCHS, SEEDS, interrupted, retime

MODES = ("video", "audio", "av", "energy", "drop")


def network():
    model = TemporalRegressor()
    model.start = nn.Conv1d(20, 32, 1)
    return model


def select(x, mode):
    """Standardized zeros remove a modality, preserving identical input width."""
    if mode not in MODES:
        raise ValueError(mode)
    x = x.clone()
    if mode == "audio":
        x[..., :16] = 0
    if mode == "video":
        x[..., 16:] = 0
    if mode == "energy":
        x[..., 17:] = 0
    return x


def fit(train_audio, retime_seeds):
    if torch.cuda.device_count() != 1:
        raise RuntimeError("Expected exactly one visible MIG")
    torch.set_num_threads(1)
    device = torch.device("cuda:0")
    tr = load_v0("physink", "train")
    fallback = tr["obs_vision"].mean((0, 1), dtype=np.float64).astype(np.float32)
    if train_audio.shape != (2, len(tr["z_true"]), 64, 4) or len(retime_seeds) != 2:
        raise ValueError("Audio rows must match the two retimed training views")
    sources, xy, labels = [], [], []
    for i, key in enumerate(retime_seeds):
        z, c = retime(tr["z_true"], tr["contact_mask"], key)
        v = interrupted(rerender(z, key+200000), fallback, key+300000)
        sources.append(torch.cat((video_features(v, True), torch.from_numpy(train_audio[i])), 2))
        xy.append(torch.from_numpy(z[..., :2])/12.)
        labels.append(torch.from_numpy(c).float())
    x = torch.stack(sources).float().to(device)
    xy, labels = torch.stack(xy).float().to(device), torch.stack(labels).to(device)
    scale, mu = torch.std_mean(x, dim=(0, 1, 2))
    scale = scale.clamp_min(1e-6)
    x = ((x-mu)/scale).clamp(-4, 4)
    runs = []
    for seed in SEEDS:
        for mode in MODES:
            start = time.monotonic()
            torch.manual_seed(seed)
            model = network().to(device)
            opt = torch.optim.AdamW(model.parameters(), lr=.003, weight_decay=1e-4)
            sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=EPOCHS)
            order = torch.Generator().manual_seed(seed+10000)
            keep = torch.Generator(device=device).manual_seed(seed+20000)
            features = select(x, mode)
            for epoch in range(EPOCHS):
                j = epoch % 2
                for idx in torch.randperm(x.shape[1], generator=order).to(device).split(BATCH):
                    xb = features[j, idx]
                    if mode == "drop":
                        xb[..., 16:] *= (torch.rand((len(idx), 1, 1), device=device, generator=keep) >= .5)
                    opt.zero_grad(set_to_none=True)
                    y = model(xb)
                    loss = F.mse_loss(y[..., :2], xy[j, idx]) + .5*F.binary_cross_entropy_with_logits(
                        y[..., 2], labels[j, idx])
                    loss.backward()
                    nn.utils.clip_grad_norm_(model.parameters(), 1.)
                    opt.step()
                sched.step()
            if not torch.isfinite(loss):
                raise ValueError("Nonfinite training loss")
            torch.save(dict(state=model.cpu().state_dict(), mu=mu.cpu(), scale=scale.cpu(),
                            fallback=torch.tensor(fallback), seed=seed, mode=mode),
                       output() / f"sound_{mode}_{seed}.pt")
            runs.append(dict(mode=mode, seed=seed, epochs=EPOCHS, batch=BATCH,
                             parameters=sum(p.numel() for p in model.parameters()),
                             seconds=round(time.monotonic()-start, 2)))
            print(runs[-1], flush=True)
    write_json(output() / "audio_fits.json", runs)

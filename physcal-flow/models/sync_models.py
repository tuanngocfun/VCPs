"""Position/contact sharing experiment. Timing labels are never passed to a network."""
import hashlib
import json
import os
from pathlib import Path
import time

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from eval.review_io import MANIFEST, load_v0, output, write_json
from models.review_robust import rerender, video_features
from models.robustness_train import BATCH, EPOCHS, interrupted, retime

SEEDS = range(911, 916)
MODES = ("video", "shared", "separate", "shared_jitter", "separate_jitter",
         "wide", "wide_jitter")


class Tower(nn.Module):
    def __init__(self, features, width, outputs):
        super().__init__()
        self.start = nn.Conv1d(features, width, 1)
        self.residual = nn.ModuleList(nn.Conv1d(width, width, 3, dilation=d, padding=d)
                                      for d in (1, 2, 4, 8, 16))
        self.head = nn.Conv1d(width, outputs, 1)

    def forward(self, x):
        h = self.start(x.transpose(1, 2))
        for conv in self.residual:
            h = h + F.silu(conv(h))
        return self.head(h).transpose(1, 2)


class Predictors(nn.Module):
    def __init__(self, mode):
        super().__init__()
        if mode not in MODES:
            raise ValueError(mode)
        self.base = mode.removesuffix("_jitter")
        if self.base in ("shared", "video"):
            self.joint = Tower(17, 32, 3)
        else:
            self.position = Tower(16, 32 if self.base == "wide" else 23, 2)
            self.contact = Tower(17, 32 if self.base == "wide" else 22, 1)

    def forward(self, x):
        if self.base == "video":
            x = torch.cat((x[..., :16], torch.zeros_like(x[..., 16:])), -1)
        if self.base in ("shared", "video"):
            return self.joint(x)
        return torch.cat((self.position(x[..., :16]), self.contact(x)), dim=-1)


def delay_energy(x, delay):
    """Shift only energy, retaining endpoint values outside the received window."""
    t = torch.arange(x.shape[1], device=x.device)[None, :]
    idx = (t-delay[:, None]).clamp(0, x.shape[1]-1)
    return torch.cat((x[..., :16], torch.gather(x[..., 16:], 1, idx[..., None])), dim=2)


def training_data(device):
    path = Path(os.environ["ROBUSTNESS_LOOPS"])/"loop-009_sound"/"results"
    info = json.loads((path/"sound.json").read_text())
    if (hashlib.sha256((path/"sound.npz").read_bytes()).hexdigest() != info["sha256"]
            or info["train_sha256"] != MANIFEST["files"]["datasets/physink_v0/train.npz"]["sha256"]):
        raise ValueError("Training input mismatch")
    with np.load(path/"sound.npz", allow_pickle=False) as f:
        energy = torch.from_numpy(f["train_audio"][..., :1])
    tr = load_v0("physink", "train")
    fallback = tr["obs_vision"].mean((0, 1), dtype=np.float64).astype(np.float32)
    views, positions, contacts = [], [], []
    for i, key in enumerate(info["retime_seeds"]):
        z, c = retime(tr["z_true"], tr["contact_mask"], key)
        v = interrupted(rerender(z, key+200000), fallback, key+300000)
        views.append(torch.cat((video_features(v, True), energy[i]), 2))
        positions.append(torch.from_numpy(z[..., :2])/12.)
        contacts.append(torch.from_numpy(c))
    x, xy, c = [torch.stack(l).float().to(device) for l in (views, positions, contacts)]
    sd, mu = torch.std_mean(x, dim=(0, 1, 2))
    sd = sd.clamp_min(1e-6)
    metadata = dict(mu=mu.cpu(), sd=sd.cpu(), fallback=torch.tensor(fallback), sound_sha256=info["sha256"])
    return ((x-mu)/sd).clamp(-4, 4), xy, c, metadata


def train():
    if torch.cuda.device_count() != 1:
        raise RuntimeError("Expected one allocated MIG")
    torch.set_num_threads(1)
    device = torch.device("cuda:0")
    x, xy, c, meta = training_data(device)
    runs = []
    for seed in SEEDS:
        for mode in MODES:
            start = time.monotonic()
            torch.manual_seed(seed)
            model = Predictors(mode).to(device)
            opt = torch.optim.AdamW(model.parameters(), lr=.003, weight_decay=1e-4)
            sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=EPOCHS)
            order = torch.Generator().manual_seed(seed+10000)
            rng = torch.Generator(device=device).manual_seed(seed+20000)
            for epoch in range(EPOCHS):
                j = epoch % 2
                inputs = x[j]
                if mode.endswith("_jitter"):
                    d = torch.randint(-12, 13, (len(inputs),), generator=rng, device=device)
                    inputs = delay_energy(inputs, d)
                for idx in torch.randperm(len(inputs), generator=order).to(device).split(BATCH):
                    opt.zero_grad(set_to_none=True)
                    y = model(inputs[idx])
                    loss = F.mse_loss(y[..., :2], xy[j, idx]) + .5*F.binary_cross_entropy_with_logits(
                        y[..., 2], c[j, idx])
                    loss.backward()
                    nn.utils.clip_grad_norm_(model.parameters(), 1.)
                    opt.step()
                sched.step()
            if not torch.isfinite(loss):
                raise ValueError("Nonfinite loss")
            torch.save(dict(state=model.cpu().state_dict(), mode=mode, seed=seed, **meta),
                       output()/f"{mode}_{seed}.pt")
            runs.append(dict(mode=mode, seed=seed, parameters=sum(p.numel() for p in model.parameters()),
                             epochs=EPOCHS, batch=BATCH, seconds=round(time.monotonic()-start, 3)))
            print(runs[-1], flush=True)
            write_json(output()/"model_fits.json", runs)


if __name__ == "__main__":
    train()

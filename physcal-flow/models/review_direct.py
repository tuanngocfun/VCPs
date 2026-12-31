"""Capacity control for Track A using the flow U-Net as a direct predictor."""
import time

import numpy as np
import torch
import yaml
from torch.nn import functional as F
from torch.utils.data import DataLoader, TensorDataset

from eval.review_io import ROOT, SEEDS, load_v0, output, save_cases, test_sets, write_json
from models.fmpe_backbone import TrackAFlowPolicy


def direct(model, v, a):
    # No FMPE, solver, latent-state labels or ODE sampling. Same encoder and U-Net
    # as B0, with constant zero state/time and three active output channels.
    x = v.new_zeros(len(v), v.size(1), 6)
    return model.velocity(x, v.new_zeros(len(v)), model.encode_obs(v, a))[..., :3]


def main():
    cfg = yaml.safe_load((ROOT / "configs/phase0_10g.yaml").read_text())["exp1_track_a"]
    train = load_v0("physink", "train")
    tests = test_sets("a")
    ds = TensorDataset(*(torch.from_numpy(train[k]) for k in
                         ("obs_vision", "obs_audio", "z_true", "contact_mask")))
    for seed in SEEDS:
        torch.manual_seed(seed)
        np.random.seed(seed)
        torch.cuda.reset_peak_memory_stats()
        start = time.monotonic()
        model = TrackAFlowPolicy(mode="multimodal").cuda()
        loader = DataLoader(ds, batch_size=cfg["batch_size"], shuffle=True, drop_last=True)
        opt = torch.optim.AdamW(model.parameters(), lr=cfg["fmpe_lr"], weight_decay=1e-4)
        scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=cfg["fmpe_epochs"])
        for _ in range(cfg["fmpe_epochs"]):
            for v, a, z, cm in loader:
                opt.zero_grad(set_to_none=True)
                with torch.amp.autocast("cuda", dtype=torch.bfloat16):
                    y = direct(model, v.cuda(), a.cuda())
                    loss = (F.mse_loss(y[..., :2], z[..., :2].cuda()/12.) +
                            .5 * F.binary_cross_entropy_with_logits(y[..., 2], cm.float().cuda()))
                loss.backward()
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.)
                opt.step()
            scheduler.step()
        torch.cuda.synchronize()
        record = dict(name="unet_av", seed=seed, train_sec=round(time.monotonic()-start, 3),
                      params=sum(p.numel() for p in model.parameters()),
                      peak_mib=round(torch.cuda.max_memory_allocated() / 2**20, 1))
        print(record, flush=True)
        write_json(output() / f"unet_av_{seed}.json", record)
        torch.save(model.state_dict(), output() / f"unet_av_{seed}.pt")
        model.eval()
        with torch.no_grad():
            for split, d in tests.items():
                v, a = (torch.from_numpy(d[k]).cuda() for k in ("obs_vision", "obs_audio"))
                y = torch.cat([direct(model, vb, ab) for vb, ab in zip(v.split(128), a.split(128))])
                save_cases("a", split, "unet_av", seed, xy=(y[..., :2]*12.).cpu().numpy(),
                           contact=(y[..., 2] > 0).cpu().numpy())


if __name__ == "__main__":
    main()

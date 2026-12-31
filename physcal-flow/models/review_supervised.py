"""Direct sequence prediction. Each fit uses only the training split statistics."""
import time
from concurrent.futures import ProcessPoolExecutor

import torch
from torch import nn
from torch.nn import functional as F

from eval.review_io import SEEDS, load_v0, output, save_cases, test_sets, write_json


def features(d):
    v, a = [torch.from_numpy(d[k]) for k in ("obs_vision", "obs_audio")]
    # Measured separation and relative variation in addition to absolute keypoints.
    gap = v[:, :, :2] - v[:, :, 2:]
    vis = torch.cat((v, gap), dim=2)
    return torch.cat((vis, vis - vis.mean(1, keepdim=True), a), dim=2)


class TemporalRegressor(nn.Module):
    """Non-causal, dilated 1D convolutions with an identical shape for each ablation."""
    def __init__(self):
        super().__init__()
        self.start = nn.Conv1d(16, 32, 1)
        self.layers = nn.ModuleList(
            nn.Conv1d(32, 32, 3, padding=d, dilation=d) for d in (1, 2, 4, 8, 16)
        )
        self.head = nn.Conv1d(32, 3, 1)

    def forward(self, x):
        h = self.start(x.transpose(1, 2))
        for layer in self.layers:
            h = h + F.silu(layer(h))
        return self.head(h).transpose(1, 2)


def fit(seed):
    torch.set_num_threads(1)
    tr = load_v0("physink", "train")
    x = features(tr)
    mu, sd = x.mean((0, 1)), x.std((0, 1)).clamp_min(1e-6)
    x = (x - mu) / sd
    eval_x = {split: (features(d) - mu) / sd for split, d in test_sets("a").items()}
    xy = torch.from_numpy(tr["z_true"][:, :, :2]) / 12.
    contact = torch.from_numpy(tr["contact_mask"]).float()
    for mode in ("video", "av", "drop", "audio"):
        torch.manual_seed(seed)
        model = TemporalRegressor()
        optimizer = torch.optim.AdamW(model.parameters(), lr=.003, weight_decay=1e-4)
        scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=18)
        shuffle = torch.Generator().manual_seed(10000 + seed)
        keep = torch.ones(16)
        if mode == "video":
            keep[-4:] = 0
        if mode == "audio":
            keep[:-4] = 0
        start = time.monotonic()
        for _ in range(18):
            for idx in torch.randperm(len(x), generator=shuffle).split(256):
                xb = x[idx] * keep
                if mode == "drop":
                    xb[:, :, -4:] *= (torch.rand(len(idx), 1, 1) > .5)
                optimizer.zero_grad(set_to_none=True)
                out = model(xb)
                loss = F.mse_loss(out[:, :, :2], xy[idx]) + .5 * F.binary_cross_entropy_with_logits(
                    out[:, :, 2], contact[idx])
                loss.backward()
                nn.utils.clip_grad_norm_(model.parameters(), 1.)
                optimizer.step()
            scheduler.step()
        name = f"tcn_{mode}"
        record = dict(name=name, seed=seed, train_sec=round(time.monotonic()-start, 3),
                      params=sum(p.numel() for p in model.parameters()))
        write_json(output() / f"{name}_{seed}.json", record)
        print(record, flush=True)
        torch.save(model.state_dict(), output() / f"{name}_{seed}.pt")
        model.eval()
        with torch.no_grad():
            for split, xt in eval_x.items():
                pred = torch.cat([model(b * keep) for b in xt.split(256)])
                save_cases("a", split, name, seed, xy=(12*pred[..., :2]).numpy(),
                           contact=(pred[..., 2] > 0).numpy())


if __name__ == "__main__":
    with ProcessPoolExecutor(max_workers=5) as pool:
        list(pool.map(fit, SEEDS))

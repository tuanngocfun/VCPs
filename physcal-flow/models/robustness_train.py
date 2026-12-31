"""Matched-budget video training. Only PhysInk v0 train and train-camera renders enter fit."""
import time

import numpy as np
import torch
from torch.nn import functional as F

from eval.review_io import load_v0, output, write_json
from models.review_robust import rerender, video_features
from models.review_supervised import TemporalRegressor

ARMS = ("clean", "random", "mix", "retime", "robust", "robust_only")
SEEDS = range(811, 816)
EPOCHS = 18
BATCH = 256


def retime(z, contact, seed):
    """Resample each original lift/stroke independently, preserving its two endpoints."""
    rng = np.random.default_rng(seed)
    n, t = contact.shape
    if z.shape[:2] != (n, t) or contact[:, [0, -1]].any():
        raise ValueError("Expected leading and trailing lifts")
    edges = np.diff(contact.astype(np.int8), axis=1) != 0
    time = np.empty((n, t))
    new_contact = np.empty_like(contact)
    for count in np.unique(edges.sum(1)):
        if count not in (2, 4):
            raise ValueError("Expected one or two training strokes")
        ids = np.flatnonzero(edges.sum(1) == count)
        k = len(ids)
        cuts = np.nonzero(edges[ids])[1].reshape(k, count) + 1
        old = np.column_stack((np.zeros(k, int), cuts, np.full(k, t)))
        sizes = np.diff(old, axis=1)
        lengths = np.empty_like(sizes)
        lengths[:, [0, -1]] = rng.integers(2, 15, (k, 2))
        free = t - lengths[:, 0] - lengths[:, -1]
        if count == 4:
            lengths[:, 2] = rng.integers(3, 14, k)
            free -= lengths[:, 2]
            fraction = sizes[:, 1] / (sizes[:, 1] + sizes[:, 3])
            lengths[:, 1] = np.clip(np.rint(free * fraction), 6, free - 6)
            lengths[:, 3] = free - lengths[:, 1]
        else:
            lengths[:, 1] = free
        if (lengths < 2).any():
            raise ValueError("Sequence too short")
        starts = np.cumsum(lengths, axis=1) - lengths
        j = np.arange(t)[None, :]
        for s in range(count+1):
            row, col = np.nonzero((j >= starts[:, s:s+1]) & (j < (starts+lengths)[:, s:s+1]))
            fraction = (col-starts[row, s]) / (lengths[row, s]-1)
            time[ids[row], col] = old[row, s] + fraction * (sizes[row, s]-1)
            new_contact[ids[row], col] = s % 2
    lo = time.astype(int)
    rows = np.arange(n)[:, None]
    w = (time-lo)[..., None]
    out = (1-w)*z[rows, lo] + w*z[rows, np.minimum(lo+1, t-1)]
    return out.astype(z.dtype), new_contact


def interpolate(vis, mask, fallback):
    """Apply the availability mask before any geometry or clip statistics."""
    vis = np.asarray(vis, dtype=np.float32)
    if vis.ndim != 3 or vis.shape[-1] != 4:
        raise ValueError("Expected cap/rim coordinate pairs")
    n, t, _ = vis.shape
    valid = np.isfinite(vis.reshape(n, t, 2, 2)).all(-1)
    if mask is not None:
        if mask.shape != valid.shape:
            raise ValueError("Expected one tracking flag per keypoint")
        valid &= np.asarray(mask, bool)
    if valid.all():
        return vis
    out = vis.copy()
    for i, key in zip(*np.nonzero(~valid.all(1))):
        known = np.flatnonzero(valid[i, :, key])
        missing = np.flatnonzero(~valid[i, :, key])
        for d in (key*2, key*2+1):
            out[i, missing, d] = (np.interp(missing, known, vis[i, known, d])
                                  if len(known) else fallback[d])
    return out


def interrupted(vis, fallback, seed):
    rng = np.random.default_rng(seed)
    n, t, _ = vis.shape
    width = rng.integers(4, 17, (n, 1))
    start = rng.integers(0, t+1-width)
    span = (np.arange(t) >= start) & (np.arange(t) < start+width)
    # One quarter intact, one quarter each cap, rim or both missing.
    lost = rng.integers(0, 4, (n, 1)) & np.array([1, 2])
    return interpolate(vis, ~(span[..., None] & (lost[:, None, :] > 0)), fallback)


def features(vis, z, c, device):
    return (video_features(vis, True).to(device=device, dtype=torch.float32),
            torch.as_tensor(z[..., :2], device=device, dtype=torch.float32)/12.,
            torch.as_tensor(c, device=device, dtype=torch.float32))


def train_arm(arm, seed, views, fallback, device):
    start = time.monotonic()
    # Anchor normalization to the first augmented view for all mixed variants.
    mu = views[0][0].mean((0, 1))
    sd = views[0][0].std((0, 1)).clamp_min(1e-6)
    xs = torch.stack([((v[0]-mu)/sd).clamp(-4, 4) for v in views])
    ys = torch.stack([v[1] for v in views])
    cs = torch.stack([v[2] for v in views])
    torch.manual_seed(seed)
    net = TemporalRegressor().to(device)
    opt = torch.optim.AdamW(net.parameters(), lr=.003, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=EPOCHS)
    gen = torch.Generator().manual_seed(10000+seed)
    n = len(ys[0])
    row = torch.arange(n, device=device)
    for epoch in range(EPOCHS):
        # Each clip sees every view equally often. Mix clean and varied rows in a batch.
        choice = ((row + epoch) % len(views) if len(views) == 3
                  else torch.full_like(row, epoch % len(views)))
        for idx in torch.randperm(n, generator=gen).to(device).split(BATCH):
            take = choice[idx], idx
            opt.zero_grad(set_to_none=True)
            y = net(xs[take])
            loss = F.mse_loss(y[..., :2], ys[take]) + .5*F.binary_cross_entropy_with_logits(
                y[..., 2], cs[take])
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 1.)
            opt.step()
        sched.step()
    last = float(loss.detach())
    if not np.isfinite(last):
        raise ValueError("Nonfinite loss")
    path = output() / f"{arm}_{seed}.pt"
    torch.save(dict(state=net.cpu().state_dict(), mu=mu.cpu(), sd=sd.cpu(),
                    fallback=torch.as_tensor(fallback)), path)
    info = dict(arm=arm, seed=seed, n=n, epochs=EPOCHS, updates=EPOCHS*((n+BATCH-1)//BATCH),
                parameters=sum(p.numel() for p in net.parameters()),
                fit_seconds=round(time.monotonic()-start, 3), last_batch_loss=last)
    print(info, flush=True)
    return info


@torch.inference_mode()
def predict(checkpoint_path, vis, mask):
    ck = torch.load(checkpoint_path, map_location="cpu", weights_only=True)
    net = TemporalRegressor()
    net.load_state_dict(ck["state"])
    net.eval()
    filled = interpolate(vis, mask, ck["fallback"].numpy())
    x = ((video_features(filled, True)-ck["mu"])/ck["sd"]).clamp(-4, 4)
    y = torch.cat([net(b) for b in x.split(BATCH)]).numpy()
    if not np.isfinite(y).all():
        raise ValueError("Nonfinite prediction")
    return 12.*y[..., :2], y[..., 2] > 0


def main():
    torch.set_num_threads(1)
    if torch.cuda.device_count() != 1:
        raise RuntimeError("Request exactly one Slurm MIG")
    device = torch.device("cuda:0")
    print(torch.__version__, torch.cuda.get_device_name(device))
    train = load_v0("physink", "train")
    vis, z, c = [train[k] for k in ("obs_vision", "z_true", "contact_mask")]
    clean = features(vis, z, c, device)
    fallback = vis.mean((0, 1), dtype=np.float64).astype(np.float32)
    results = []
    for seed in SEEDS:
        normal, varied, masked = [], [], []
        for j in (1, 2):
            key = 100*seed+j
            normal.append(features(rerender(z, key), z, c, device))
            zt, ct = retime(z, c, key+200000)
            v = rerender(zt, key)
            varied.append(features(v, zt, ct, device))
            masked.append(features(interrupted(v, fallback, key+300000), zt, ct, device))
        arms = dict(clean=[clean], random=normal, mix=normal+[clean],
                    retime=varied+[clean], robust=masked+[clean], robust_only=masked)
        for arm in ARMS:
            results.append(train_arm(arm, seed, arms[arm], fallback, device))
        write_json(output() / "fits.json", results)


if __name__ == "__main__":
    main()

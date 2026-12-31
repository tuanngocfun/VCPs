"""Post-hoc video TCN controls. No change to the primary protocol or pilot data."""
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import torch
from torch.nn import functional as F

from eval.review_io import SEEDS, load_v0, output, save_cases, sibling, test_sets, write_json
from models.review_geometry import project_to_paper_line
from models.review_supervised import TemporalRegressor
from physics.sim_train_a import project_pinhole_np


def rerender(z, seed, return_state=False):
    """Training camera only. Keep latent XY and contact, vary length and angles."""
    rng = np.random.default_rng(seed)
    n, t, _ = z.shape
    phase = np.linspace(0, 1, t)
    def drift(size):
        freq = rng.uniform(.3, 1.5, (n, 1))
        mag = rng.uniform(-size, size, (n, 1))
        return np.deg2rad(mag) * np.sin(2*np.pi*freq*phase + rng.uniform(0, 2*np.pi, (n, 1)))
    alpha = np.clip(z[..., 4]+drift(16), np.deg2rad(36), np.deg2rad(74))
    phi = z[..., 5]+drift(20)
    axis = np.stack([np.cos(alpha)*np.cos(phi), np.cos(alpha)*np.sin(phi), np.sin(alpha)], 2)
    length = rng.uniform(125, 165, (n, 1, 1))
    rim = np.clip((85.-z[..., 2:3])/axis[..., 2:3], 5., length-5.)
    projected = np.concatenate([project_pinhole_np(z[..., :3]+axis*s) for s in (length, rim)], 2)
    noisy = projected + rng.uniform(.002, .006, (n, 1, 1))*rng.normal(size=projected.shape)
    if return_state:
        # FMPE also needs supervision for the newly rendered angles.
        state = z.copy()
        state[..., 4], state[..., 5] = alpha, phi
        return noisy.astype(np.float32), state
    return noisy.astype(np.float32)


def video_features(vis, geometry):
    v = torch.from_numpy(vis)
    core = torch.cat([v, v[..., :2]-v[..., 2:]], 2)
    line = torch.from_numpy(project_to_paper_line(vis, np.zeros_like(vis[..., :2]))) if geometry else v[..., :2]*0
    return torch.cat([core, core-core.mean(1, keepdim=True), line, line-line.mean(1, keepdim=True)], 2)


def fit(seed):
    torch.set_num_threads(1)
    train = load_v0("physink", "train")
    tests = test_sets("a")
    tests["extra"] = dict(np.load(output() / "extra.npz"))
    xy = torch.from_numpy(train["z_true"][..., :2])/12.
    c = torch.from_numpy(train["contact_mask"]).float()
    # Two independent rerenders, reused by both augmented arms. Equal updates.
    aug = [rerender(train["z_true"], 100*seed+j) for j in (1, 2)]
    for name in ("original", "clipped", "line", "randomized", "combined"):
        geom = name in ("line", "combined")
        augment = name in ("randomized", "combined")
        t0 = time.monotonic()
        raw = [video_features(v, geom) for v in (aug if augment else [train["obs_vision"]])]
        mu, sd = raw[0].mean((0, 1)), raw[0].std((0, 1)).clamp_min(1e-6)
        def norm(u):
            scaled = (u-mu)/sd
            return scaled if name == "original" else scaled.clamp(-4, 4)
        torch.manual_seed(seed)
        model = TemporalRegressor()
        if name == "original":
            model.load_state_dict(torch.load(sibling("loop-003_supervised") / f"tcn_video_{seed}.pt", weights_only=True))
        else:
            xs = [norm(u) for u in raw]
            opt = torch.optim.AdamW(model.parameters(), lr=.003, weight_decay=1e-4)
            sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=18)
            shuffle = torch.Generator().manual_seed(10000+seed)
            for epoch in range(18):
                for idx in torch.randperm(len(c), generator=shuffle).split(256):
                    opt.zero_grad(set_to_none=True)
                    y = model(xs[epoch % len(xs)][idx])
                    loss = F.mse_loss(y[..., :2], xy[idx]) + .5 * F.binary_cross_entropy_with_logits(y[..., 2], c[idx])
                    loss.backward()
                    torch.nn.utils.clip_grad_norm_(model.parameters(), 1.)
                    opt.step()
                sched.step()
            torch.save(model.state_dict(), output() / f"{name}_{seed}.pt")
        print(seed, name, round(time.monotonic()-t0, 2), flush=True)
        model.eval()
        with torch.no_grad():
            for split, d in tests.items():
                x = norm(video_features(d["obs_vision"], geom))
                y = torch.cat([model(b) for b in x.split(256)])
                save_cases("a", split, name, seed, xy=(y[..., :2]*12.).numpy(), contact=(y[..., 2]>0).numpy())


if __name__ == "__main__":
    with ProcessPoolExecutor(max_workers=5) as pool:
        list(pool.map(fit, SEEDS))

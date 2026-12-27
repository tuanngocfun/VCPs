"""Evaluate the five new Track A fits and independently repeat Track B FMPE."""
import hashlib
import time

import torch
import torch.nn.functional as F
import yaml
from torch.utils.data import DataLoader, TensorDataset

from eval.review_io import DATA, ROOT, SEEDS, load_v0, output, save_cases, sibling, test_sets, write_json
from models.fmpe_backbone import TrackAFlowPolicy, TrackBFlowPolicy
from models.run_exp2_track_b import _StateScaler, _train_fmpe_b
from models.v_phys import decode_track_a_state
from physics.solver_surrogate_b import rollout_surrogate_s1_torch


@torch.no_grad()
def predict_a(model, ds, split, name, seed):
    v, a = [torch.from_numpy(ds[k]).cuda() for k in ("obs_vision", "obs_audio")]
    predictions = []
    # The three blocks contain the same 300 trajectories, in identical order.
    # Reuse initial draws across SNR and models so video-only results are invariant.
    for i in range(0, len(v), 100):
        block = i % 300 if split == "fresh" else i
        torch.manual_seed(100000 + seed + 1000 * block)
        cond = model.encode_obs(v[i:i+100], a[i:i+100])
        draws = model.sample_heun_ode(cond, (64, 6), n_samples=16, nfe=20)
        predictions.append(decode_track_a_state(draws))
    z = torch.cat(predictions)
    mean = z.mean(dim=1)
    contact = (mean[..., 3] > .15) & (mean[..., 2] < .45)
    prob = ((z[..., 3] > .15) & (z[..., 2] < .45)).float().mean(1)
    traj = z[..., :2].flatten(2)
    truth = torch.from_numpy(ds["z_true"][..., :2]).cuda().flatten(1)
    # Distinct-draw U statistic, as in the pilot. M=16.
    es = (traj - truth[:, None]).norm(dim=-1).mean(1) - torch.cdist(traj, traj).sum((1, 2)) / (2*16*15)
    save_cases("a", split, name, seed, xy=mean[..., :2].cpu().numpy(), contact=contact.cpu().numpy(),
               prob=prob.cpu().numpy(), energy=es.cpu().numpy())


def run_a():
    tests = test_sets("a")
    for seed in SEEDS:
        for name in ("flow_video", "flow_av", "grpo"):
            checkpoint = sibling("loop-001_flow") / f"{name}_{seed}.pt"
            model = TrackAFlowPolicy(mode="video_only" if name == "flow_video" else "multimodal")
            model.load_state_dict(torch.load(checkpoint, map_location="cpu", weights_only=True))
            model.cuda().eval()
            t0 = time.monotonic()
            for split, ds in tests.items():
                predict_a(model, ds, split, name, seed)
            print(name, seed, round(time.monotonic() - t0, 2), "seconds", flush=True)


@torch.no_grad()
def predict_b(model, scaler, ds, split, seed, large=False):
    # For matched releases reset the sampling stream across solvers.
    torch.manual_seed(seed + 200000)
    x, r = [torch.from_numpy(ds[k]).cuda() for k in ("obs_impacts", "obs_release")]
    n = 128 if large else 32
    cond = model.encode_obs(x, r)
    z = torch.cat([scaler.decode(model.sample_heun_ode(c, (13,), n_samples=n, nfe=20))
                   for c in cond.split(16384 // n)])
    # Keep the v0 verifier horizon (750 ms) and smoothing. Nested sample sizes.
    faces = torch.cat([rollout_surrogate_s1_torch(part, n_steps=750)[1]
                       for part in z.flatten(0, 1).split(16384)]).view(len(x), n)
    for m in ([8, 32, 128] if large else [32]):
        probs = .999 * F.one_hot(faces[:, :m], 6).float().mean(1) + .001 / 6.
        tag = f"pilot11_m{m}" if seed == 11 else "fmpe"
        save_cases("b", split, tag, seed, probs=probs.cpu().numpy())
    if seed == 11:
        torch.save(z[:, :32].contiguous().cpu(), output() / f"state_{split}.pt")


def run_b():
    tests = test_sets("b")
    train = load_v0("dicechaos", "train")
    imp, rel, truth = [torch.from_numpy(train[k]) for k in ("obs_impacts", "obs_release", "z_true")]
    scaler = _StateScaler(truth)
    ds = TensorDataset(imp, rel, scaler.encode(truth))
    cfg = yaml.safe_load((ROOT / "configs/phase0_10g.yaml").read_text())["exp2_track_b"]
    for seed in [11, *SEEDS]:
        t0 = time.monotonic()
        torch.manual_seed(seed)
        model = TrackBFlowPolicy()
        if seed == 11:
            path = DATA / "checkpoints/exp2_track_b/b0_fmpe_seed11.pt"
            model.load_state_dict(torch.load(path, map_location="cpu", weights_only=True))
            write_json(output() / "pilot11.json", {"sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
        else:
            loader = DataLoader(ds, batch_size=cfg["batch_size"], shuffle=True, drop_last=True)
            duration = _train_fmpe_b(model, loader, cfg["fmpe_epochs"], cfg["fmpe_lr"], torch.device("cuda"))
            write_json(output() / f"fmpe_{seed}.json", dict(seed=seed, train_sec=duration))
            torch.save(model.state_dict(), output() / f"fmpe_{seed}.pt")
        model.cuda().eval()
        for split, test in tests.items():
            predict_b(model, scaler, test, split, seed, large=(seed == 11 and split in ("fresh_s2", "fresh_s3")))
        print("fmpe", seed, round(time.monotonic() - t0, 2), "seconds", flush=True)


if __name__ == "__main__":
    print(torch.cuda.get_device_properties(0))
    run_a()
    run_b()
    print("Peak allocated MiB", torch.cuda.max_memory_allocated() / 2**20)

"""Grouped real OnHW evaluation. Run as `python -B -m models.robustness_real`.

Requires one allocated GPU, RESULTS_DIR and the sibling loop-001_datasets.
The supplied camera tracks and 13 sensor channels are already resampled to
100 positions per recording. Drop 25 *resampled* camera positions before
computing pixel statistics. This is offline reconstruction with future context.

Every fit uses the training partition only. All three views of each training
recording are equally weighted. Validation groups with only two views receive
the same weight as groups of three. RMSE is sqrt(mean squared 2D distance)
in normalized target coordinates. Aggregate rows average fit metrics, never
predictions. Bootstrap units are recordings and paired training seeds.
"""

from __future__ import annotations

import hashlib
import time

import numpy as np
import torch
from sklearn.linear_model import Ridge
from torch import nn

from eval.review_io import output, sibling, write_json
from eval.review_scores import csv_file, paired_effect

SEEDS = tuple(range(811, 816))
EPOCHS = 40
BATCH = 128
GAP = 25
GAP_SEED = 481961
BOOT_SEED = 481962
BOOT = 4000
LR = 0.001
WEIGHT_DECAY = 1e-4
MODES = ("video", "imu", "fusion", "robust")
CONDITIONS = ("clean", "burst")


def recording_groups(target_id, imu_id):
    """Assign a single contiguous ID per target and check the IMU bijection."""
    targets, first, group = np.unique(target_id, return_index=True, return_inverse=True)
    group = group.ravel()
    linked = np.asarray(imu_id)[first]
    if len(np.unique(linked)) != len(targets) or not np.array_equal(imu_id, linked[group]):
        raise ValueError("Target and IMU hashes must correspond one-to-one")
    return group


def load_data():
    data, meta = {}, {}
    for split in ("train", "val"):
        path = sibling("loop-001_datasets") / f"real_{split}.npz"
        with np.load(path, allow_pickle=False) as f:
            d = dict(f)
        n = len(d["target"])
        for key, width in (("target", 2), ("imu", 13), ("camera", 40)):
            x = d[key]
            if x.shape != (n, 100, width) or not np.isfinite(x).all():
                raise ValueError(f"Unexpected {split} {key} data")
            hashes = [hashlib.sha256(row.tobytes()).hexdigest() for row in x]
            if not np.array_equal(hashes, d[key + "_id"]):
                raise ValueError(f"Stale {split} {key} hashes")
        d["group"] = recording_groups(d["target_id"], d["imu_id"])
        counts = np.bincount(d["group"])
        d["weight"] = n / (len(counts) * counts[d["group"]])
        data[split] = d
        meta[split] = dict(views=n, recordings=len(counts),
                           views_per_recording={str(k): int((counts == k).sum()) for k in np.unique(counts)},
                           sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    overlap = {k: len(set(data["train"][k]) & set(data["val"][k]))
               for k in ("camera_id", "imu_id", "target_id")}
    if any(overlap.values()):
        raise ValueError(f"Exact sequences shared between partitions: {overlap}")
    meta["shared_exact"] = overlap
    return data["train"], data["val"], meta


def gap_starts(groups, rng, probability=1.0):
    """One iid gap per recording, shared by its views. Minus one means intact."""
    n = int(np.max(groups)) + 1
    starts = rng.integers(0, 100 - GAP + 1, size=n)
    starts[rng.random(n) >= probability] = -1
    return starts[groups]


def interrupt(camera: torch.Tensor, starts: torch.Tensor) -> torch.Tensor:
    """Linearly bridge gaps, using nearest valid values for boundary gaps."""
    last = camera.shape[1] - 1
    rows = torch.arange(len(camera), device=camera.device)
    left = torch.where(starts == 0, starts + GAP, starts - 1).clamp(0, last)
    right = torch.where(starts + GAP > last, starts - 1, starts + GAP).clamp(0, last)
    t = torch.arange(last + 1, device=camera.device)[None, :]
    replace = (starts[:, None] >= 0) & (t >= starts[:, None]) & (t < starts[:, None] + GAP)
    u = ((t - left[:, None]).to(camera.dtype) / (GAP + 1)).unsqueeze(-1)
    a, b = camera[rows, left, None], camera[rows, right, None]
    return torch.where(replace[..., None], a + u * (b - a), camera)


def video_features(camera: torch.Tensor) -> torch.Tensor:
    points = camera.unflatten(-1, (20, 2))
    spread, centroid = torch.std_mean(points, dim=-2, correction=0)
    return torch.cat((centroid, spread), dim=-1)


def select_channels(x, mode):
    """Keep capacity and initialization matched. Excluded channels are constant."""
    if mode == "video":
        return torch.cat((x[..., :4], torch.zeros_like(x[..., 4:])), -1)
    if mode == "imu":
        return torch.cat((torch.zeros_like(x[..., :4]), x[..., 4:]), -1)
    return x


class Residual(nn.Module):
    def __init__(self, dilation):
        super().__init__()
        self.path = nn.Sequential(
            nn.Conv1d(64, 64, 3, padding=dilation, dilation=dilation),
            nn.BatchNorm1d(64), nn.GELU(), nn.Dropout(0.1),
            nn.Conv1d(64, 64, 3, padding=dilation, dilation=dilation),
            nn.BatchNorm1d(64),
        )

    def forward(self, x):
        return torch.nn.functional.gelu(x + self.path(x))


def make_tcn():
    """A 125-sample receptive field from symmetric dilated convolutions."""
    return nn.Sequential(nn.Conv1d(17, 64, 1), *[Residual(d) for d in (1, 2, 4, 8, 16)],
                         nn.Conv1d(64, 2, 1))


def fit_tcn(mode, seed, train, train_camera, x, test, mean, scale, prior):
    """Train exactly 40 epochs, using the final weights only."""
    torch.manual_seed(seed)
    order = torch.Generator(device=x.device).manual_seed(seed)
    gap_rng = np.random.default_rng(seed + 100000)
    model = make_tcn().to(x.device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=LR, weight_decay=WEIGHT_DECAY)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=EPOCHS)
    weights = torch.as_tensor(train["weight"], device=x.device, dtype=x.dtype)
    residual = torch.as_tensor(train["target"], device=x.device, dtype=x.dtype) - prior
    amplitude = residual.square().mean().sqrt().clamp_min(1e-6)
    y = residual / amplitude
    features = select_channels(x, mode)
    for _ in range(EPOCHS):
        if mode == "robust":
            starts = gap_starts(train["group"], gap_rng, probability=0.5)
            distorted = interrupt(train_camera, torch.as_tensor(starts, device=x.device))
            video = (video_features(distorted) - mean[:4]) / scale[:4]
            features = torch.cat((video, x[..., 4:]), dim=-1)
        for idx in torch.randperm(len(x), generator=order, device=x.device).split(BATCH):
            optimizer.zero_grad(set_to_none=True)
            pred = model(features[idx].transpose(1, 2)).transpose(1, 2)
            loss = ((pred - y[idx]).square().mean((1, 2)) * weights[idx]).mean()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
        schedule.step()
    model.eval()
    predictions = {}
    with torch.no_grad():
        for condition, obs in test.items():
            inputs = select_channels(obs, mode)
            residual_hat = torch.cat([model(batch.transpose(1, 2)).transpose(1, 2)
                                      for batch in inputs.split(BATCH)])
            predictions[condition] = (prior + amplitude * residual_hat).cpu().numpy()
    torch.save(dict(state_dict=model.cpu().state_dict(), mode=mode, seed=seed,
                    mean=mean.cpu(), scale=scale.cpu(), prior=prior.cpu(), amplitude=amplitude.cpu()),
               output() / f"real_{mode}_{seed}.pt")
    return predictions


def ridge_predictions(name, x, train, test):
    """Fixed penalties, no search. Use standardized training channels."""
    columns = {"ridge_frame": slice(0, 2), "ridge_video": slice(0, 4),
               "ridge_imu": slice(4, None), "ridge_fusion": slice(None)}[name]
    framewise = name == "ridge_frame"
    steps = np.rint(np.linspace(0, 99, 20)).astype(int)
    def design(tensor):
        arr = tensor[..., columns].cpu().numpy().astype(float)
        return arr.reshape(-1, 2) if framewise else arr[:, steps].reshape(len(arr), -1)
    n = len(train["target"])
    target = train["target"].reshape(n * 100 if framewise else n, -1)
    weights = np.repeat(train["weight"], 100) if framewise else train["weight"]
    model = Ridge(alpha=1.0 if framewise else 100.0)
    model.fit(design(x), target, sample_weight=weights)
    np.savez(output() / f"real_{name}.npz", coef=model.coef_, intercept=model.intercept_,
             steps=np.arange(100) if framewise else steps)
    return {key: model.predict(design(t)).reshape(-1, 100, 2) for key, t in test.items()}


def recording_mse(pred, truth, groups):
    """Average squared errors across frames and views *before* taking a root."""
    if pred.shape != truth.shape or not np.isfinite(pred).all():
        raise ValueError("Missing or invalid real predictions")
    per_view = ((pred.astype(float) - truth)**2).mean(axis=1)
    counts = np.bincount(groups)
    sums = np.zeros((len(counts), 2))
    np.add.at(sums, groups, per_view)
    return sums / counts[:, None]


def metrics(cases):
    x, y = cases.mean(axis=0)
    return dict(mse_x=x, mse_y=y, mse=(x+y)/2, rmse=np.sqrt(x+y))


def save_fit(model, seed, predictions, val, losses, rows, elapsed):
    cases = {}
    for condition, pred in predictions.items():
        scores = recording_mse(pred, val["target"], val["group"])
        cases[condition] = scores
        losses.setdefault((condition, model), {})[seed] = scores.sum(axis=1)
        rows.append(dict(model=model, seed=seed, condition=condition, recordings=len(scores),
                         views=len(pred), seconds=elapsed, **metrics(scores)))
    np.savez_compressed(output() / f"real_cases_{model}_{seed}.npz", **cases)


def summarize(rows, losses):
    summary = []
    for condition, model in losses:
        fits = [r for r in rows if r["condition"] == condition and r["model"] == model]
        row = dict(condition=condition, model=model, fits=len(fits),
                   recordings=fits[0]["recordings"], views=fits[0]["views"])
        for metric in ("mse_x", "mse_y", "mse", "rmse"):
            vals = [r[metric] for r in fits]
            row[metric] = np.mean(vals)
            row[metric + "_sd"] = np.std(vals, ddof=1) if len(vals) > 1 else None
        summary.append(row)
    n = rows[0]["recordings"]
    rng = np.random.default_rng(BOOT_SEED)
    weights = rng.multinomial(n, np.full(n, 1/n), size=BOOT) / n
    comparisons = []
    pairs = [("fusion", "video"), ("fusion", "imu"), ("robust", "fusion"), ("robust", "video"),
             ("video", "ridge_frame"), ("video", "ridge_video"), ("imu", "ridge_imu"),
             ("fusion", "ridge_fusion"), ("robust", "ridge_fusion"), ("fusion", "mean")]
    def contrast(a, b):
        def stack(key):
            return np.stack([v for _, v in sorted(losses[key].items())])
        # The review helper's 'a' selects a square-root transform on the
        # recording-level radial MSE, with no conversion to millimeters.
        stats = paired_effect(stack(a), stack(b), weights, "a", rng)
        comparisons.append(dict(first=a[1], first_condition=a[0], second=b[1],
                                second_condition=b[0], metric="rmse", recordings=n, **stats))
    for condition in CONDITIONS:
        for m1, m2 in pairs:
            contrast((condition, m1), (condition, m2))
    for condition, model in losses:
        if condition == "clean":
            contrast(("burst", model), ("clean", model))
    return summary, comparisons


def main():
    out = output()
    out.mkdir(parents=True, exist_ok=True)
    train, val, manifest = load_data()
    if torch.cuda.device_count() != 1:
        raise RuntimeError("Run with one visible GPU in the Slurm allocation")
    device = torch.device("cuda:0")
    torch.backends.cudnn.benchmark = False
    torch.backends.cudnn.deterministic = True
    # Initialize CUDA before asking the allocator for per-device counters.
    torch.cuda.init()
    torch.cuda.reset_peak_memory_stats(0)
    def tensor(arr):
        return torch.as_tensor(arr, dtype=torch.float32, device=device)
    def features(camera, imu):
        return torch.cat((video_features(camera), tensor(imu)), dim=-1)

    camera = tensor(train["camera"])
    x = features(camera, train["imu"])
    scale, mean = torch.std_mean(x, dim=(0, 1), correction=0)
    scale = scale.clamp_min(1e-6)
    x = (x - mean) / scale
    prior = tensor(np.average(train["target"], weights=train["weight"], axis=0))
    val_camera = tensor(val["camera"])
    starts = gap_starts(val["group"], np.random.default_rng(GAP_SEED))
    damaged = interrupt(val_camera, torch.as_tensor(starts, device=device))
    test = {"clean": (features(val_camera, val["imu"]) - mean) / scale,
            "burst": (features(damaged, val["imu"]) - mean) / scale}
    np.savez_compressed(out / "real_groups.npz", recording_id=np.unique(val["target_id"]),
                        view_group=val["group"], gap_start_by_view=starts,
                        input_mean=mean.cpu().numpy(), input_sd=scale.cpu().numpy(),
                        train_mean=prior.cpu().numpy())
    manifest.update(dict(
        device=torch.cuda.get_device_name(device), torch=str(torch.__version__),
        seeds=SEEDS, epochs=EPOCHS, batch=BATCH, optimizer="AdamW with epoch cosine decay",
        initial_lr=LR, weight_decay=WEIGHT_DECAY, grad_clip_norm=1.0,
        architecture="64 channels, symmetric 2x3 residual blocks at dilations 1,2,4,8,16, dropout 0.1",
        parameters=sum(p.numel() for p in make_tcn().parameters()),
        inputs="camera centroid and population SD over 20 xy pairs, 13 IMU/force channels, train z-scores",
        response="normalized target minus train mean trajectory, one shared residual RMS scale",
        train_augmentation="robust only, 0.5 probability per recording per epoch, 25 contiguous samples",
        burst_length=GAP, gap_seed=GAP_SEED,
        test_augmentation="uniform start 0..75 per recording after temporal resampling to 100",
        interpolation="linear in 40 camera channels, nearest valid at boundaries, before feature extraction",
        ridge="framewise centroid alpha 1, sequence alpha 100 at 20 equally spaced rounded positions",
        grouping="target digest bijective with IMU digest. Individual view losses averaged within recording",
        cases="real_cases_* arrays clean/burst are per-recording MSE [x,y] in real_groups.recording_id order",
        units="supplied normalized target coordinates. mse = (mse_x+mse_y)/2, rmse = sqrt(mse_x+mse_y)",
        aggregation="arithmetic mean of individual fit metrics, no pooling over fits",
        intervals="95% percentiles by recording alone and crossed with matched seeds, Student t by seed alone",
        bootstrap_repetitions=BOOT, bootstrap_seed=BOOT_SEED,
    ))
    print(manifest, flush=True)
    losses, rows = {}, []
    average = np.broadcast_to(prior.cpu().numpy(), val["target"].shape)
    save_fit("mean", 0, dict.fromkeys(CONDITIONS, average), val, losses, rows, 0.0)
    for name in ("ridge_frame", "ridge_video", "ridge_imu", "ridge_fusion"):
        start = time.perf_counter()
        pred = ridge_predictions(name, x, train, test)
        save_fit(name, 0, pred, val, losses, rows, time.perf_counter() - start)
    for seed in SEEDS:
        for mode in MODES:
            start = time.perf_counter()
            pred = fit_tcn(mode, seed, train, camera, x, test, mean, scale, prior)
            save_fit(mode, seed, pred, val, losses, rows, time.perf_counter() - start)
            print(mode, seed, "clean/burst RMSE", rows[-2]["rmse"], rows[-1]["rmse"],
                  "seconds", rows[-1]["seconds"], flush=True)
            csv_file("real_seeds.csv", rows)
    summary, comparisons = summarize(rows, losses)
    csv_file("real_scores.csv", summary)
    csv_file("real_contrasts.csv", comparisons)
    manifest["peak_allocated_mib"] = torch.cuda.max_memory_allocated(device) / 2**20
    write_json(out / "real_manifest.json", manifest)


if __name__ == "__main__":
    main()

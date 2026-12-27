"""Two-position retrospective interpolation on UCI Pendigits.

Run from the project root with RESULTS_DIR set and `python -B -m eval.sync_digits`.
All source data stay in memory. This is an offline tablet-coordinate proxy,
with neither camera imagery nor observed tracking failures. The original
variable-length data are primary. The published eight-point representation
uses whole-digit preprocessing, so its masked predictions are secondary.
"""

from __future__ import annotations

import csv
import hashlib
import io
from itertools import combinations
import re
import subprocess
import urllib.request
import zipfile

import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.spatial import cKDTree
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler

from eval.review_io import output, write_json

URL = "https://archive.ics.uci.edu/static/public/81/pen+based+recognition+of+handwritten+digits.zip"
SHA256 = "1e02bea023613c2b11c9492f6f34caf975420455934f3527d270cee9a1f03b64"
METHODS = ("linear", "cubic", "pchip", "ridge", "knn", "fourier_ridge")
SEED = 519807
N_BOOT = 10000
CHUNK = 4096
K = 32
BANK = 32000
N_FREQ = 256


def parse_unipen(text):
    """Read digit blocks. Infer writer code and local sequence from COMMENT."""
    records, annotations = [], []
    for block in text.split(".SEGMENT")[1:]:
        digit = int(re.search(r'DIGIT[^\n]*"(\d)"', block)[1])
        note = re.search(r"\.COMMENT\s+(\d+)\s+(\d+)\s+(\d+)", block)
        if note is None or int(note[1]) != digit:
            raise ValueError("Digit and comment mismatch")
        pen = re.findall(r"\.PEN_DOWN(.*?)\.PEN_UP", block, flags=re.S)
        if not pen or len(pen) != block.count(".PEN_DOWN") or len(pen) != block.count(".PEN_UP"):
            raise ValueError("Unpaired stroke boundaries")
        strokes = [np.fromstring(body.strip(), dtype=np.int32, sep=" ").reshape(-1, 2) for body in pen]
        if any(not len(s) or s.min() < 0 or s.max() > 500 for s in strokes):
            raise ValueError("Unexpected tablet coordinates")
        annotations.append([digit, int(note[2]), int(note[3])])
        records.append(strokes)
    return records, np.asarray(annotations)


def native_windows(records):
    """Every length-eight window entirely within one physical pen-down stroke."""
    views, owners = [], []
    for digit_id, strokes in enumerate(records):
        for stroke in strokes:
            if len(stroke) >= 8:
                windows = np.lib.stride_tricks.sliding_window_view(stroke, 8, axis=0)
                views.append(windows.swapaxes(1, 2))
                owners.extend([digit_id] * len(windows))
    # Fixed tablet box scale. No normalization by unobserved extrema or length.
    return np.concatenate(views).astype(float) / 500, np.asarray(owners)


def load_split(archive, suffix, expected_digits, expected_writers):
    raw = subprocess.run(["gzip", "-dc"], input=archive.read(f"pendigits-orig.{suffix}.Z"),
                         capture_output=True, check=True, timeout=20).stdout
    records, tags = parse_unipen(raw.decode("ascii"))
    table = np.loadtxt(io.BytesIO(archive.read(f"pendigits.{suffix}")), delimiter=",", dtype=int)
    if table.shape != (expected_digits, 17) or not np.array_equal(tags[:, 0], table[:, -1]):
        raise ValueError("Raw and resampled digit rows do not agree")
    writer = tags[:, 1]
    if not np.array_equal(np.unique(writer), np.arange(1, expected_writers + 1)):
        raise ValueError("Unexpected split-local writer grouping")
    for group in np.unique(writer):
        nums = np.sort(tags[writer == group, 2])
        if not np.array_equal(nums, np.arange(1, len(nums) + 1)):
            raise ValueError("Unexpected within-writer sequence IDs")
    x = table[:, :-1].reshape(-1, 8, 2)
    if not ((x.min(1) == 0).all() and (x.max(1) == 100).all()):
        raise ValueError("Eight-point full-trace scaling has changed")
    native, index = native_windows(records)
    lengths = [len(s) for record in records for s in record]
    info = dict(digits=len(records), strokes=len(lengths), writers=expected_writers,
                stroke_lengths=[min(lengths), max(lengths)],
                short_strokes=sum(n < 8 for n in lengths), native_windows=len(native),
                digits_with_windows=len(np.unique(index)),
                digits_per_writer=np.bincount(writer)[1:].tolist())
    # Keep no digit labels or identities in either feature matrix.
    return dict(native=native, owners=index, published=x / 100, writer=writer), info


def load_source():
    with urllib.request.urlopen(URL, timeout=60) as response:
        payload = response.read(3_000_000)
    if hashlib.sha256(payload).hexdigest() != SHA256:
        raise ValueError("UCI archive digest mismatch")
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        train, tr = load_split(archive, "tra", 7494, 30)
        test, te = load_split(archive, "tes", 3498, 14)
    shared = len({r.tobytes() for r in train["published"]} & {r.tobytes() for r in test["published"]})
    return train, test, dict(train=tr, test=te, shared_exact_published_digits=shared)


def observations(paths, start):
    """Return six observed positions and their indices. No hidden XY enter features."""
    if not 1 <= start <= 5 or paths.shape[1:] != (8, 2):
        raise ValueError("Expected a two-position interior gap in eight 2D samples")
    ticks = np.delete(np.arange(8), [start, start + 1])
    return paths[:, ticks], ticks


def linear_bridge(visible, start):
    left, right = visible[:, start - 1:start], visible[:, start:start + 1]
    return left + np.array([1/3, 2/3])[None, :, None] * (right - left)


def features(visible, ticks):
    # Visible local velocities across the retained positions and the observed
    # starting point form an invertible representation of the six coordinates.
    velocity = np.diff(visible, axis=1) / np.diff(ticks)[None, :, None]
    return np.column_stack((visible[:, 0], velocity.reshape(len(visible), -1)))


def fourier_ridge(x, residual, test, seed):
    """Add random Fourier features of an RBF kernel to the linear correction.

    Fit using chunked normal equations to avoid a dense all-pairs Gram matrix.
    The intercept is unpenalized. No validation or test-dependent parameters.
    """
    rng = np.random.default_rng(seed)
    freq = rng.normal(0, np.sqrt(2 / x.shape[1]), (x.shape[1], N_FREQ))
    phase = rng.uniform(0, 2*np.pi, N_FREQ)

    def design(batch):
        phi = np.cos(batch @ freq + phase) * np.sqrt(2 / N_FREQ)
        return np.column_stack((np.ones(len(batch)), batch, phi))

    size = 1 + x.shape[1] + N_FREQ
    lhs = np.eye(size)
    lhs[0, 0] = 0
    rhs = np.zeros((size, residual.shape[1]))
    for start in range(0, len(x), CHUNK):
        rows = slice(start, start + CHUNK)
        z = design(x[rows])
        lhs += z.T @ z
        rhs += z.T @ residual[rows]
    coef = np.linalg.solve(lhs, rhs)
    return np.concatenate([design(test[i:i+CHUNK]) @ coef for i in range(0, len(test), CHUNK)])


def predict(train, test, start, seed):
    """Fit corrections to the linear interpolant on the supplied training rows."""
    tr, ticks = observations(train, start)
    te, _ = observations(test, start)
    base = linear_bridge(te, start)
    pred = {"linear": base}
    for method, interpolator in (("cubic", CubicSpline), ("pchip", PchipInterpolator)):
        kwargs = {"bc_type": "natural"} if method == "cubic" else {}
        parts = []
        for i in range(0, len(te), CHUNK):
            spline = interpolator(ticks, te[i:i+CHUNK], axis=1, **kwargs)
            parts.append(spline([start, start + 1]))
        pred[method] = np.concatenate(parts)

    target = (train[:, start:start+2] - linear_bridge(tr, start)).reshape(len(tr), 4)
    scaler = StandardScaler()
    x = scaler.fit_transform(features(tr, ticks))
    q = scaler.transform(features(te, ticks))
    reg = Ridge(alpha=1.0).fit(x, target)
    pred["ridge"] = base + reg.predict(q).reshape(base.shape)
    bank = np.arange(len(x))
    if len(x) > BANK:
        bank = np.random.default_rng(seed).choice(len(x), BANK, replace=False)
    tree = cKDTree(x[bank])
    means = []
    for i in range(0, len(q), CHUNK):
        _, indices = tree.query(q[i:i+CHUNK], k=K, workers=1)
        means.append(target[bank[indices]].mean(axis=1))
    pred["knn"] = base + np.concatenate(means).reshape(base.shape)
    pred["fourier_ridge"] = base + fourier_ridge(x, target, q, seed).reshape(base.shape)
    return pred


def digit_mse(pred, truth, owners, n):
    """Pool hidden XY squared errors by digit before any writer inference."""
    counts = np.bincount(owners, minlength=n)
    losses = np.empty((n, len(METHODS), 2))
    for i, name in enumerate(METHODS):
        per_window = ((pred[name] - truth)**2).mean(axis=1)
        if not np.isfinite(per_window).all():
            raise ValueError("Nonfinite gap loss")
        sums = np.zeros((n, 2))
        np.add.at(sums, owners, per_window)
        losses[:, i] = sums / np.maximum(counts[:, None], 1)
    return losses[counts > 0], counts > 0


def writer_scores(losses, groups):
    """Equal weights across digits within a writer, then across writers."""
    return np.stack([losses[groups == g].mean(axis=0) for g in np.unique(groups)])


def summarize(dataset, gap, losses, groups, n_windows, reports):
    writers = np.unique(groups)
    per_writer = writer_scores(losses, groups)
    radial_mse = per_writer.sum(axis=-1)
    n = len(writers)
    if n != 14:
        raise ValueError("The held-out sample must still contain 14 writers")
    weights = np.random.default_rng(SEED).multinomial(n, np.full(n, 1/n), size=N_BOOT) / n
    boots = np.sqrt(weights @ radial_mse)
    rmse = np.sqrt(radial_mse.mean(axis=0))
    info = dict(dataset=dataset, gap=gap, writers=n, digits=len(groups), windows=n_windows)
    for i, name in enumerate(METHODS):
        lo, hi = np.quantile(boots[:, i], [.025, .975])
        mx, my = per_writer[:, i].mean(axis=0)
        reports["scores"].append(dict(**info, model=name, mse_x=mx, mse_y=my, rmse=rmse[i],
                                      lo=lo, hi=hi))
        for j, writer in enumerate(writers):
            reports["writers"].append(dict(dataset=dataset, gap=gap, model=name,
                                            writer_test=writer, digits=int((groups == writer).sum()),
                                            rmse=np.sqrt(radial_mse[j, i])))
    for j, i in combinations(range(len(METHODS)), 2):
        delta = boots[:, i] - boots[:, j]
        lo, hi = np.quantile(delta, [.025, .975])
        reports["contrasts"].append(dict(**info, first=METHODS[i], second=METHODS[j],
                                         delta=rmse[i]-rmse[j], lo=lo, hi=hi,
                                         writer_wins=int((radial_mse[:, i] < radial_mse[:, j]).sum())))


def main():
    dest = output()
    dest.mkdir(parents=True, exist_ok=True)
    train, test, meta = load_source()
    print(meta, flush=True)
    reports = {k: [] for k in ("scores", "writers", "contrasts")}
    cases = {"methods": np.array(METHODS)}
    for dataset in ("native", "published"):
        native = dataset == "native"
        x, y = train[dataset], test[dataset]
        owners = test["owners"] if native else np.arange(len(y))
        all_losses = []
        for start in ((3,) if native else range(1, 6)):
            pred = predict(x, y, start, SEED + start)
            losses, keep = digit_mse(pred, y[:, start:start+2], owners, len(test["writer"]))
            groups = test["writer"][keep]
            summarize(dataset, start, losses, groups, len(y), reports)
            all_losses.append(losses)
            print(dataset, "start", start, "complete", flush=True)
        cases[dataset + "_mse"] = np.stack(all_losses)
        cases[dataset + "_writers"] = groups
        cases[dataset + "_test_rows"] = np.flatnonzero(keep)
        if not native:
            summarize(dataset, "all", np.mean(all_losses, axis=0), groups, 5 * len(y), reports)

    for table, rows in reports.items():
        with (dest / f"digits_{table}.csv").open("w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
    np.savez_compressed(dest / "digits_cases.npz", **cases)
    meta.update(dict(
        source=URL, sha256=SHA256, seed=SEED,
        credit="Alpaydin & Alimoglu (1996). Pen-Based Recognition of Handwritten Digits. UCI. CC BY 4.0.",
        doi="https://doi.org/10.24432/C5MG6K",
        writer_definition="Split-local writer code inferred from the middle COMMENT field and unique contiguous sample numbers. Writer separation follows the UCI split.",
        primary="native: all length-8 overlapping windows within one pen-down stroke. Hide positions 3 and 4 (zero-indexed). Divide XY by 500.",
        secondary="published: divide XY by 100 and test all five interior two-position gaps. Whole-digit normalization and arc-length resampling precede masking.",
        interpretation="Offline missing-coordinate proxy. No camera, digit labels or writer IDs supplied to predictors.",
        estimand="Square root of mean radial squared error. Average points and gaps within digit, then digits within writer, then writers equally.",
        inference="Paired 95% percentile intervals from resampling 14 test writers, conditional on the training set. First minus second. Exploratory unadjusted comparisons.",
        bootstrap_repetitions=N_BOOT,
        fit="Train only, separate models by dataset and gap start. Standardized visible start point and five inter-sample velocities predict residuals to linear interpolation.",
        methods=list(METHODS), cubic="natural", ridge_alpha=1.0,
        knn=dict(k=K, weights="uniform", train_bank_cap=BANK),
        fourier_ridge=dict(kernel="RBF random Fourier features plus linear inputs", frequencies=N_FREQ,
                           gamma=1/12, alpha=1.0),
        cases="gap by test digit by method by axis. Native losses average all eligible windows per digit.",
    ))
    write_json(dest / "digits_manifest.json", meta)
    for row in reports["scores"]:
        if row["dataset"] == "native" or row["gap"] == "all":
            print(row)


if __name__ == "__main__":
    main()

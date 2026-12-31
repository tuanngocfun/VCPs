"""Check every row in the independent review's claims table without fitting models.

Run python -B -m ops.check_claims on a CPU allocation with the original meta-harness
campaigns mounted. Any missing evidence or discrepancy propagates a nonzero exit.
"""
import csv
import hashlib
from pathlib import Path

import numpy as np

PROJECT = Path(__file__).resolve().parents[1]
RESULTS = PROJECT / "results"
HARNESS = Path("/home/ngocnt/experiments/meta-harness")
R2 = HARNESS / "2026-12-26_physcal-review/loops"
R3 = HARNESS / "2026-12-26_physcal-robustness/loops"


def verify(label, value, published):
    """Compare at the printed precision, including trailing zeros."""
    decimals = len(published.partition(".")[2])
    if not np.isfinite(value) or f"{value:.{decimals}f}" != published:
        raise ValueError(f"{label} expected {published}, got {value}")
    print(f"recomputed {label} = {published} ({value:.9f})")


def rows(path):
    with path.open(newline="") as f:
        return list(csv.DictReader(f))


def archived(path, **filters):
    (row,) = [r for r in rows(RESULTS / path) if all(r[k] == v for k, v in filters.items())]
    return row


def pilot():
    # Pin only the original text. A correction above it cannot serve as evidence.
    report = "results/PHASE0_REPORT.md"
    body = (PROJECT / report).read_text()
    header = "# PhysCal-Flow — Phase-0 Pilot Empirical Report"
    original = body[body.index(header):]
    if hashlib.sha256(original.encode()).hexdigest() != (
            "3dc1606377e7c8c26c2482cec22251bf4158f27a7cddaafe6626ab7954b08380"):
        raise ValueError(f"Original text changed in {report}")
    plan = (PROJECT / "docs/05_plan_overview.md").read_text()
    if "HALT RL." not in plan or "Tip RMSE & Contact F1" not in plan:
        raise ValueError("Phase 0 gates changed")
    print(f"quoted R1 {report} §2 black box 15.5, video 7.47, physics 7.98 mm (CER unmeasured)")
    print(f"quoted R1 {report} §1 probe 1.42 mm (CER unmeasured), audio claim withdrawn")
    print(f"quoted R1 {report} §2 contact F1 GRPO 0.745 vs RejSFT 0.776. "
          "G1 (HALT RL) and G2 fail under docs/05_plan_overview.md")


def views():
    robust = R2 / "loop-009_robust/results"
    flow = R2 / "loop-011_augflow/results"
    with np.load(robust / "extra.npz") as d:
        target = d["z_true"][..., :2].astype(float)
    if len(target) != 500:
        raise ValueError("Wrong extra split")
    scores = {}
    for name, folder, published in (("combined", robust, "5.36"), ("grpo", flow, "7.63"),
                                    ("augflow", flow, "6.2")):
        errors = []
        for seed in range(701, 706):
            with np.load(folder / f"a--extra--{name}--{seed}.npz") as d:
                xy = d["xy"]
            if xy.shape != target.shape:
                raise ValueError(f"Wrong trajectory dimensions for {name} seed {seed}")
            errors.append(np.sqrt(np.mean(np.sum((xy - target)**2, axis=-1))))
        scores[name] = np.mean(errors)
        row = archived("review/augflow_scores.csv", split="extra", model=name)
        if row["rmse_mm"] != f"{scores[name]:.8f}":
            raise ValueError(f"R2 archived {name} score differs from saved trajectories")
        verify(f"R2 {name} RMSE mm (CER unmeasured)", scores[name], published)
    verify("R2 unmatched reduction %", 100 * (1 - scores["combined"] / scores["grpo"]), "29.7")
    verify("R2 matched views gain mm (CER unmeasured)", scores["augflow"] - scores["combined"], "0.85")


def loudness(energy):
    """Return quiet-frame masks for two-means and Otsu, each fit within clip."""
    a = np.asarray(energy, dtype=float)
    lo, hi = a.min(1, keepdims=True), a.max(1, keepdims=True)
    if not np.isfinite(a).all() or np.any(lo == hi):
        raise ValueError("Unusable energy trace")
    for _ in range(100):
        quiet = a <= (lo + hi) / 2
        new_lo = np.mean(a, where=quiet, axis=1, keepdims=True)
        new_hi = np.mean(a, where=~quiet, axis=1, keepdims=True)
        if np.array_equal(lo, new_lo) and np.array_equal(hi, new_hi):
            break
        lo, hi = new_lo, new_hi
    ordered = np.sort(a, axis=1)
    c = ordered.cumsum(1)
    n = np.arange(1, a.shape[1])
    m = a.shape[1] - n
    separation = c[:, :-1] / n - (c[:, -1:] - c[:, :-1]) / m
    best = np.argmax(n * m * separation**2, axis=1)
    cut = (ordered[np.arange(len(a)), best] + ordered[np.arange(len(a)), best + 1]) / 2
    return a <= (lo + hi) / 2, a < cut[:, None]


def audio():
    folder = R3 / "loop-014_confirmation/results"
    with np.load(folder / "confirmation.npz") as d:
        energy = d["obs_audio"][..., 0]
        lift = ~d["contact_mask"].astype(bool)
    if energy.shape != (900, 64) or lift.shape != energy.shape:
        raise ValueError("Wrong confirmation split")
    with np.load(folder / "confirmation_cases.npz") as d:
        for model, published in (("video", "0.765"), ("split", "0.959")):
            mask = d["model"] == model
            if not np.array_equal(d["seed"][mask], np.arange(811, 816)):
                raise ValueError(f"Wrong confirmation seeds for {model}")
            # A true negative for contact is a true positive for a lift.
            tn, fp, fn = (d[k][mask] for k in ("tn", "fp", "fn"))
            if not np.all(tn + fp == lift.sum(1)):
                raise ValueError("Stored counts disagree with lift labels")
            value = np.mean(2 * tn.sum(1) / (2 * tn + fp + fn).sum(1))
            row = archived("robustness/confirmation_scores.csv", model=model, snr_db="all")
            if row["lift_f1"] != f"{value:.8f}":
                raise ValueError(f"Archived {model} F1 differs from stored counts")
            verify(f"R3 {model} lift F1", value, published)
    for method, p, expected in zip(("two-means", "Otsu"), loudness(energy), ("0.963", "0.973")):
        verify(f"R3 {method} lift F1", 2 * (p & lift).sum() / (p.sum() + lift.sum()), expected)


def onhw():
    baseline = R3 / "loop-008_real-retry/results"
    kernel = R3 / "loop-013_kernel/results"
    modalities = R3 / "loop-016_modalities/results"
    for folder, name in ((kernel, "kernel_grid.csv"), (modalities, "modalities_scores.csv")):
        if (folder / name).read_bytes() != (RESULTS / "robustness" / name).read_bytes():
            raise ValueError(f"OnHW archive differs from original {name}")
    grid = rows(kernel / "kernel_grid.csv")
    settings = {(float(r["gamma"]), float(r["camera_weight"]), float(r["alpha"])) for r in grid}
    if len(settings) != len(grid):
        raise ValueError("Duplicated setting")
    verify("R3 distinct OnHW kernel settings", len(settings), "45")

    def clean(path):
        with np.load(path) as d:
            loss = d["clean"]
        if loss.shape != (332, 2) or (loss < 0).any():
            raise ValueError(f"Invalid per-recording MSE in {path}")
        return np.sqrt(loss.sum(axis=1).mean())

    neural = np.mean([clean(baseline / f"real_cases_robust_{s}.npz") for s in range(811, 816)])
    fusion = clean(kernel / "kernel_cases.npz")
    # The single-modality run saved pooled coordinate MSE, not individual cases.
    row = archived("robustness/modalities_scores.csv", model="kernel_video", condition="clean")
    camera = np.sqrt(float(row["mse_x"]) + float(row["mse_y"]))
    verify("R3 OnHW gap-trained neural RMSE", neural, "0.2210")
    verify("R3 OnHW fusion kernel RMSE", fusion, "0.1881")
    verify("R3 OnHW camera kernel RMSE from coordinate MSE", camera, "0.2073")
    verify("R3 OnHW pen gain over camera kernel", camera - fusion, "0.019")


def main():
    from ops.check_sync_claims import check

    pilot()
    views()
    audio()
    onhw()
    check()
    print("All nine claims-table rows checked.")


if __name__ == "__main__":
    main()

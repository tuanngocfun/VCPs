"""Build matched PhysInk evaluation clips with the original held-out simulator.

Run from the project root with `RESULTS_DIR=... python -m physics.review_paired_a`.
Each pair_id denotes one trajectory rendered at three noise levels. The latent
arrays below are for post-generation integrity checks and diagnostics only.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

import numpy as np
import yaml

from physics.sim_test_oom_a import generate_sim_test_oom_split
from physics.stroke_generator import OOM_SHARP_GLYPHS

SEED = 51209
N_PAIRS = 300
SNRS_DB = (20.0, 10.0, 0.0)
MATCHED_FIELDS = ("obs_vision", "z_true", "contact_mask", "glyph_id", "pen_length_mm")


def geometry_diagnostics(split: dict[str, np.ndarray], height: float) -> dict:
    """Count each trajectory once. Reconstruct geometry from stored float32 states."""
    z = split["z_true"][..., 2].astype(np.float64)
    dz = np.sin(split["z_true"][..., 4].astype(np.float64))
    length = split["pen_length_mm"][:, None].astype(np.float64)
    # Same distance bounds as rod_keypoints_3d_np in sim_train_a.py.
    s = (height - z) / np.maximum(dz, 0.25)
    issues = {
        "cap_below_occluder": z + length * dz < height,
        "rim_clamped": (s < 5.0) | (s > length - 5.0),
    }

    def summarize(mask: np.ndarray) -> dict:
        n_pairs = int(mask.sum())
        frames = n_pairs * z.shape[1]
        result = {"pairs": n_pairs, "frames": frames}
        for name, issue in issues.items():
            affected = issue[mask]
            count = int(affected.sum())
            n_any = int(affected.any(axis=1).sum())
            result[name] = {
                "frames": count,
                "frame_fraction": count / frames if frames else None,
                "pairs_any_frame": n_any,
                "pair_fraction": n_any / n_pairs if n_pairs else None,
            }
        return result

    ids = split["glyph_id"]
    return {
        "occluder_height_mm": height,
        "overall": summarize(np.ones(len(ids), dtype=bool)),
        "by_glyph": {
            glyph: summarize(ids == 100 + i) for i, glyph in enumerate(OOM_SHARP_GLYPHS)
        },
    }


def main() -> None:
    dest = Path(os.environ["RESULTS_DIR"])
    dest.mkdir(parents=True, exist_ok=True)
    config = Path(__file__).resolve().parents[1] / "configs" / "phase0_10g.yaml"
    cfg = yaml.safe_load(config.read_text(encoding="utf-8"))["datasets"]["track_a"]
    kwargs = dict(
        n_per_snr=N_PAIRS,
        seq_len=int(cfg["seq_len"]),
        fps=float(cfg["fps"]),
        occluder_height_mm=float(cfg["occluder_height_mm"]),
        pen_length_range_mm=tuple(map(float, cfg["test_pen_length_range_mm"])),
        seed=SEED,
    )
    # Restart the entire RNG stream for each level, including the noise draws.
    splits = [generate_sim_test_oom_split(snrs_db=[snr], **kwargs) for snr in SNRS_DB]
    first = splits[0]
    for snr, split in zip(SNRS_DB, splits):
        if split["snr_db"].shape != (N_PAIRS,) or not np.all(split["snr_db"] == snr):
            raise ValueError(f"Unexpected SNR or row count at {snr} dB")
        for key in MATCHED_FIELDS:
            if not np.array_equal(split[key], first[key]):
                raise ValueError(f"Pairing failed for {key} at {snr} dB")
        for key, values in split.items():
            if not np.isfinite(values).all():
                raise ValueError(f"Nonfinite {key} at {snr} dB")
    for i, split in enumerate(splits):
        for previous in splits[:i]:
            if np.any(np.all(split["obs_audio"] == previous["obs_audio"], axis=(1, 2))):
                raise ValueError("At least one clip has identical audio across SNRs")

    combined = {key: np.concatenate([split[key] for split in splits]) for key in first}
    combined["pair_id"] = np.tile(np.arange(N_PAIRS, dtype=np.int32), len(splits))
    path = dest / "paired_a.npz"
    np.savez_compressed(path, **combined)
    report = {
        **kwargs,
        "snrs_db": SNRS_DB,
        "total_rows": int(combined["pair_id"].size),
        "matched_fields_checked": MATCHED_FIELDS,
        "pairing": "Each pair_id shares trajectory, vision and noise realization across SNRs",
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "geometry": geometry_diagnostics(first, kwargs["occluder_height_mm"]),
    }
    (dest / "paired_a.json").write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    print(f"Saved {path} and paired_a.json", report["geometry"]["overall"])


if __name__ == "__main__":
    main()

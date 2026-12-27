"""Small read-only data interface for the follow-up experiments."""
import hashlib
import json
import os
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT / "manifests/dataset_sha256.json").read_text())
DATA = Path(os.getenv("PHYSCAL_INPUT", MANIFEST["data_root"]))
SEEDS = range(701, 706)


def output():
    return Path(os.environ["RESULTS_DIR"])


def load_v0(dataset, split):
    key = f"datasets/{dataset}_v0/{split}.npz"
    path = DATA / key
    meta = MANIFEST["files"][key]
    if hashlib.sha256(path.read_bytes()).hexdigest() != meta["sha256"]:
        raise ValueError(f"Data hash mismatch: {key}")
    with np.load(path, allow_pickle=False) as f:
        ds = dict(f)
    if any(len(x) != meta["n_rows"] or not np.isfinite(x).all() for x in ds.values()):
        raise ValueError(f"Bad array in {key}")
    return ds


def write_json(path, obj):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, indent=2, allow_nan=False) + "\n")
    tmp.replace(path)


def sibling(name):
    """Resolve inputs under sibling loops, with an override for standalone use."""
    return Path(os.environ.get("REVIEW_LOOPS", output().parents[1])) / name / "results"


def test_sets(track):
    paired = sibling("loop-004_paired")
    if track == "a":
        out = {"val": load_v0("physink", "val_id"), "v0": load_v0("physink", "test_oom")}
        names = ["a"]
        hashes = {"paired_a.npz": json.loads((paired / "paired_a.json").read_text())["sha256"]}
    else:
        out = dict(val=load_v0("dicechaos", "val_id"), s2=load_v0("dicechaos", "test_fp64"),
                   s3=load_v0("dicechaos", "test_event"))
        names = ["legacy", "s2", "s3"]
        hashes = json.loads((paired / "paired_diagnostics.json").read_text())["files"]
    for key in names:
        path = paired / f"paired_{key}.npz"
        if hashlib.sha256(path.read_bytes()).hexdigest() != hashes[path.name]:
            raise ValueError(f"Paired data hash mismatch: {key}")
        with np.load(path, allow_pickle=False) as f:
            out["fresh" if key == "a" else f"fresh_{key}"] = dict(f)
    return out


def save_cases(track, split, name, seed, **arrays):
    if not all(np.isfinite(arr).all() for arr in arrays.values()):
        raise ValueError(f"Non-finite prediction for {name}")
    np.savez(output() / f"{track}--{split}--{name}--{seed}.npz", **arrays)

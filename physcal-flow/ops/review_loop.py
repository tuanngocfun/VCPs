"""Run the workspace meta-harness with PhysCal inputs instead of the default OCR inputs."""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(os.environ["META_HARNESS_WORKSPACE"]) / "scripts"))
import meta_harness as mh


def inputs(loop_dir, loop):
    paths = [p for folder in ("models", "physics", "eval", "ops") for p in (ROOT / folder).glob("*.py")]
    paths += [ROOT / "slurm/review.sh", ROOT / "configs/phase0_10g.yaml", ROOT / "docs/review_protocol.md"]
    paths += list((ROOT / "docs").glob("robustness*.md"))
    paths += list((ROOT / "tests").glob("test_robustness*.py"))
    paths += list((ROOT / "docs").glob("sync*.md"))
    paths += list((ROOT / "realdata").glob("*.py"))
    paths += list((ROOT / "tests").glob("test_rehearsal*.py"))
    paths += [ROOT / name for name in ("docs/STEP1_PROTOCOL.md", "slurm/rehearse.sh") if (ROOT / name).exists()]
    paths += list((ROOT / "tests").glob("test_sync*.py"))
    # run_loop's final check also expects its two standard workspace keys.
    workspace = mh.workspace_root()
    return {
        "repositories": {
            "nom_ids": mh.git_state(workspace / "nom-ids"),
            "nom_ocr_inference": mh.git_state(workspace / "nom-ocr-inference"),
        },
        "repository": mh.git_state(ROOT),
        "dataset": mh.read_json(ROOT / "manifests/dataset_sha256.json"),
        "sha256": {str(p.relative_to(ROOT)): mh.sha256_file(p) for p in sorted(paths)},
    }


if __name__ == "__main__":
    mh.capture_inputs = inputs
    raise SystemExit(mh.run_loop(*sys.argv[1:]))

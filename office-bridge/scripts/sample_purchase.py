"""Build standalone sample outputs using only built-in fixtures and a fresh database."""

import sys
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from bridge import evidence, run_api, runs, store


def main():
    (ROOT / ".tmp").mkdir(exist_ok=True)
    out = ROOT / "examples"
    out.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=ROOT / ".tmp") as directory:
        path = Path(directory) / "example.db"
        store.init(path, demo=True)
        with store.connect(path) as db:
            sid = db.execute("SELECT id FROM spaces WHERE sample=1").fetchone()[0]
            current = run_api.demo(db, sid)["id"]
            prior = runs.list_runs(db, sid)[1]["id"]
            report = runs.full(db, sid, current)
            report["created"] = "2026-12-31T12:00:00.000Z"
            bundle = evidence.bundle(report)
            evidence.verify_bundle(bundle)
            delta = runs.changes_csv(
                db, sid, current, {"against": prior, "change": "changed"}
            )
            (out / "evidence.zip").write_bytes(bundle)
            (out / "changed.csv").write_bytes(delta.replace(b"\r\n", b"\n"))
            (out / "purchasing-samples.zip").write_bytes(run_api.templates().body)


if __name__ == "__main__":
    main()

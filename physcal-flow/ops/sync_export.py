"""Collect small aggregate artifacts only after successful Slurm runs."""
import csv
import hashlib
import json
from pathlib import Path
import re
import shutil
import sys


def export(campaign, dest):
    meta = json.loads((campaign/"campaign.json").read_text())
    dest.mkdir(parents=True, exist_ok=True)
    jobs, files = [], {}
    for stage in sorted((campaign/"loops").glob("loop-*")):
        record = json.loads((stage/"loop.json").read_text())
        if record["status"] != "passed" or record["execution"]["exit_code"] != 0:
            raise ValueError(f"Incomplete {stage.name}")
        log, = (stage/"logs").glob("phys-*.out")
        job = dict(stage=stage.name, log=log.name,
                   log_sha256=hashlib.sha256(log.read_bytes()).hexdigest(),
                   runtime_seconds=record["execution"]["runtime_seconds"])
        if stage.name.endswith("_tests"):
            job["tests"] = re.search(r"\d+ passed in [\d.]+s", log.read_text()).group()
        jobs.append(job)
        for src in sorted((stage/"results").iterdir()):
            if src.suffix not in {".csv", ".json", ".png"} or src.name == "digits_writers.csv":
                continue
            if src.name in files:
                raise ValueError(f"Ambiguous artifact {src.name}")
            if src.suffix == ".csv":
                with src.open(newline="") as f:
                    rows = list(csv.DictReader(f))
                if not rows or any(v is None or v.lower() in ("nan","inf","-inf")
                                   for row in rows for v in row.values()):
                    raise ValueError(f"Invalid table {src}")
            if src.suffix == ".json":
                json.loads(src.read_text())
            shutil.copyfile(src, dest/src.name)
            files[src.name] = dict(stage=stage.name, sha256=hashlib.sha256(src.read_bytes()).hexdigest())
    if len(jobs) != len(meta["loops"]) or len(jobs) != 11:
        raise ValueError("Unexpected stage count")
    (dest/"run_manifest.json").write_text(json.dumps(dict(
        campaign=meta["id"], jobs=jobs, artifacts=files), indent=2)+"\n")
    print(f"Verified {len(jobs)} stages, exported {len(files)} aggregate files to {dest}")


if __name__ == "__main__":
    export(*map(Path, sys.argv[1:]))

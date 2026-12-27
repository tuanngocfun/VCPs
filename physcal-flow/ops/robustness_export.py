"""Export aggregate evidence from a completed robustness campaign. No datasets or weights."""
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path


def export(campaign, dest):
    dest.mkdir(exist_ok=True, parents=True)
    loops = sorted((campaign / "loops").glob("loop-*"))
    jobs, artifacts = [], {}
    stages = {}
    for loop in loops:
        name = loop.name.split("_", 1)[1]
        meta = json.loads((loop/"loop.json").read_text())
        logs = list((loop/"logs").glob("phys-*.out"))
        if len(logs) != 1:
            raise ValueError(f"Expected one Slurm log in {loop}")
        log = logs[0]
        job = dict(loop=loop.name, slurm_log=log.name, status=meta["status"],
                   exit_code=meta["execution"]["exit_code"],
                   duration_s=meta["execution"]["runtime_seconds"],
                   log_sha256=hashlib.sha256(log.read_bytes()).hexdigest())
        jobs.append(job)
        if meta["status"] != "passed":
            if name == "real" and any(p.name.endswith("_real-retry") for p in loops):
                job["note"] = "GPU counter initialization failed before training. See real-retry."
                continue
            raise ValueError(f"Stage incomplete: {loop}")
        if name == "tests":
            match = re.search(r"\d+ passed in [\d.]+s", log.read_text())
            if not match:
                raise ValueError("No passing test summary")
            job["tests"] = match.group()
        stages[{"real-retry": "real", "finalplots": "figures"}.get(name, name)] = loop
    keep = {
        "datasets": ["sources.json"], "fit": ["fits.json"], "stress": ["stress.json"],
        "replay": ["uji.json"], "real": ["real_*.csv", "real_manifest.json"],
        "evaluate": ["*.csv", "evaluation.json"], "sound": ["sound.json"],
        "audio": ["audio_*.json", "audio_*.csv"], "dice": ["dice_*.csv", "dice_manifest.json"],
        "figures": ["tracking.png", "real.png"], "kernel": ["kernel_*.csv", "kernel_manifest.json"],
        "confirmation": ["confirmation*.csv", "confirmation.json"],
        "modalities": ["modalities*.csv", "modalities.json"],
    }
    for name, patterns in keep.items():
        for pattern in patterns:
            paths = sorted((stages[name]/"results").glob(pattern))
            if not paths:
                raise FileNotFoundError(f"No {pattern} under {name}")
            for path in paths:
                if path.name in artifacts:
                    raise ValueError("Ambiguous file name")
                shutil.copyfile(path, dest/path.name)
                artifacts[path.name] = dict(loop=stages[name].name,
                                             sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    info = dict(campaign=campaign.name, jobs=jobs, artifacts=artifacts)
    (dest/"run_manifest.json").write_text(json.dumps(info, indent=2)+"\n")
    print(f"Exported {len(artifacts)} aggregate files from {len(loops)} Slurm stages to {dest}")


if __name__ == "__main__":
    export(*map(Path, sys.argv[1:]))

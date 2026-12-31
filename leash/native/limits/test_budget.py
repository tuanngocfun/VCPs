"""Can a classifier that used less work on MNIST break the same fixed cap?"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from time import perf_counter_ns

ROOT = Path(__file__).resolve().parents[2]
COMPILER = [sys.executable, "-B", ROOT / "native/leashc.py"]
CAP = 12_500_000_000
NAMES = ("full", "rows", "middle", "four")


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def witness(path, row):
    """Keep labels, counts and intensities fixed. Move the only varying pixel."""
    pos = 28 * row + 27
    black = bytes(784)
    def point(value):
        return bytes(pos) + bytes([value]) + bytes(783 - pos)

    def batch(image):
        return b"".join(bytes([digit]) + image for digit in range(10))

    with path.open("wb") as stream:
        for _ in range(3):
            stream.write(batch(black) * 16)
            bright = batch(point(255))
            for _ in range(5984):
                stream.write(bright)
        stream.write(point(128) * 10_000)

    # Update one puts every sample in slot zero (all seeds tie), mean 254.
    # Update two assigns the dark examples to slot one. Slot zero reaches
    # 255. All digits have the same centers, so digit zero wins every tie.
    return (point(255) + black * 15) * 10 + bytes(10_000)


def capped(text):
    require(text.count("budget 1000000000000;") == 1, "missing original budget")
    return text.replace("budget 1000000000000;", f"budget {CAP};")


def grouped(source):
    begin = source.index("        let col: int = 0;")
    end = source.index("        if (distance >= incumbent)", begin)
    body = Path(__file__).with_name("four.lsh.in").read_text(encoding="ascii")
    return source[:begin] + "        " + body.rstrip() + "\n" + source[end:]


def compile_case(work, tmp, name, reports):
    base = "middle" if name == "four" else name
    original = (work / f"{base}.lsh").read_text(encoding="ascii")
    require(digest(original.encode("ascii")) == reports[base]["source_sha256"], "source drift")
    text = capped(grouped(original) if name == "four" else original)
    path = tmp / f"{name}.lsh"
    binary = tmp / name
    path.write_text(text, encoding="ascii")
    check = subprocess.run([*COMPILER, "bound", path], capture_output=True, timeout=60)
    bound = json.loads(check.stdout)
    allowed = name in ("full", "four")
    require(bound["budget"] == CAP and bound["proven"] == allowed and
            (bound["work_bound"] <= CAP) == allowed, f"unexpected bound for {name}")
    command = [*COMPILER, "build", "--meter", path, "-o", binary]
    strict = subprocess.run(command + ["--require-bound"], capture_output=True, timeout=60)
    require(strict.returncode == check.returncode == (0 if allowed else 3)
            and binary.exists() == allowed, f"unexpected strict build for {name}")
    if not allowed:
        # The ordinary build still meters all work and stops at the same cap.
        subprocess.run(command, check=True, timeout=60)
    return {"source_sha256": digest(text.encode("ascii")), "bound": bound["work_bound"],
            "strict_exit": strict.returncode, "runs": {}}


def execute(binary, path, expected, fail):
    with path.open("rb") as src:
        start = perf_counter_ns()
        proc = subprocess.run([binary], stdin=src, capture_output=True, timeout=180)
        elapsed = (perf_counter_ns() - start) / 1e6
    error = proc.stderr.decode("ascii").strip()
    meter = re.fullmatch(r"LEASH_WORK=(\d+)", error)
    if fail:
        require(proc.returncode == 70 and "work budget exhausted" in error
                and len(proc.stdout) < len(expected) and expected.startswith(proc.stdout),
                f"expected an incomplete output and exhausted budget, got {error}")
    else:
        require(proc.returncode == 0 and meter and proc.stdout == expected,
                f"wrong output or status, got {error}")
    return {"exit": proc.returncode, "ms": elapsed, "bytes": len(proc.stdout),
            "sha256": digest(proc.stdout), "stderr": error,
            "ticks": int(meter[1]) if meter else None}


def run(out):
    work = out / "work"
    reports = json.loads((out / "pruning.json").read_bytes())
    baseline = json.loads((out / "summary.json").read_bytes())
    study = {"cap": CAP, "inputs": {}, "programs": {}}
    arms = study["programs"]
    with tempfile.TemporaryDirectory(dir=work) as folder:
        tmp = Path(folder)
        for name in NAMES:
            arms[name] = compile_case(work, tmp, name, reports)
        for case, row in (("mnist", None), ("first", 13), ("last", 27)):
            if row is None:
                path = work / "input3.u8"
                expected = (work / "k16.u8").read_bytes()
                require(digest(expected) == reports["full"]["stdout_sha256"], "wrong MNIST output")
            else:
                path = tmp / "witness.u8"
                expected = witness(path, row)
            require(path.stat().st_size == 149_140_000, "wrong stream length")
            sha = digest(path.read_bytes())
            if row is None:
                require(sha == baseline["streams_sha256"]["3"], "wrong MNIST stream")
            study["inputs"][case] = {"sha256": sha, "expected_sha256": digest(expected)}
            for name, arm in arms.items():
                fail = case == "last" and name in ("rows", "middle")
                result = execute(tmp / name, path, expected, fail)
                arm["runs"][case] = result
                if not fail:
                    require(0 < result["ticks"] <= min(CAP, arm["bound"]), "meter outside bound")
                if case == "mnist" and name in reports:
                    require(result["ticks"] == reports[name]["measured_work"], "MNIST drift")
                print(f"{case:5} {name:6} bound={arm['bound']} strict={arm['strict_exit']} "
                      f"exit={result['exit']} bytes={result['bytes']} {result['stderr']}", flush=True)
    (out / "budget.json").write_text(json.dumps(study, indent=2) + "\n", encoding="ascii")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "build/scale")
    run(parser.parse_args().out.resolve())

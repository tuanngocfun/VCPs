"""Compile real executables and compare their commands with independent oracles."""
import argparse
import hashlib
import heapq
import json
import os
import platform
import random
import shutil
import subprocess
import sys
import tempfile
import time
from itertools import groupby
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
COMPILER = [sys.executable, "-B", "native/leashc.py"]
CORPUS = [
    "native/apps/wc.lsh", "native/apps/rle_encode.lsh",
    "native/apps/rle_decode.lsh", "native/apps/route.lsh",
    "src/leash.hpp", "src/leash.cpp", "src/main.cpp", "src/pool.cpp",
]
SEED = 314159


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


class Run:
    def __init__(self, out, tmp):
        self.out = out
        self.tmp = tmp
        self.commands = {}
        self.checks = []
        self.diagnostics = []
        self.transcript = []
        self.stats = {
            "os": platform.system(), "os_release": platform.release(),
            "machine": platform.machine(), "python": platform.python_version(),
            "seed": SEED, "checks": self.checks,
        }

    def save(self, name, text):
        (self.out / name).write_bytes(text.encode("utf-8") if isinstance(text, str) else text)

    def log(self, line):
        self.transcript.append(line)
        print(line, flush=True)

    def invoke(self, args, data=b"", timeout=20, env=None):
        return subprocess.run(args, cwd=ROOT, input=data, capture_output=True,
                              timeout=timeout, env=env)

    def build(self, source):
        name = Path(source).stem
        target = self.tmp / (name + (".exe" if os.name == "nt" else ""))
        proc = self.invoke([*COMPILER, "build", source, "-o", str(target)], timeout=90)
        require(proc.returncode == 0 and target.is_file(),
                f"build failed: {source}\n{proc.stdout!r}\n{proc.stderr!r}")
        self.commands[name] = [str(target)]
        self.log(f"BUILD {source} -> {target.name} ({target.stat().st_size} bytes)")

    def check(self, name, app, data, expected=None, status=0):
        proc = self.invoke(self.commands[app], data)
        require(proc.returncode == status,
                f"{name} got exit {proc.returncode}, expected {status}: {proc.stderr!r}")
        if expected is not None:
            require(proc.stdout == expected,
                    f"{name} output differs: got {proc.stdout[:100]!r}, want {expected[:100]!r}")
        if status == 70:
            require(proc.stderr, f"{name} trapped without diagnostic")
            self.record_diagnostic(name, proc.stderr)
        self.checks.append({
            "case": name, "app": app, "exit": status, "input_bytes": len(data),
            "output_bytes": len(proc.stdout), "output_sha256": digest(proc.stdout),
        })
        self.log(f"PASS {name} | {app} exit {status} | {len(data)} -> {len(proc.stdout)} bytes")
        return proc.stdout

    def record_diagnostic(self, name, text):
        # Keep the failure message, removing machine-specific checkout paths.
        message = text.decode("utf-8", "replace").strip()
        for path, tag in [(self.tmp, "<tmp>"), (ROOT, "<root>")]:
            message = message.replace(str(path), tag).replace(path.as_posix(), tag)
        self.diagnostics.append(f"{name}\n{message}\n")

    def reject(self, name, source):
        path = self.tmp / "invalid.lsh"
        path.write_bytes(source.encode("ascii"))
        proc = self.invoke([*COMPILER, "check", str(path)])
        require(proc.returncode > 0 and proc.stderr and b"Traceback" not in proc.stderr,
                f"{name}: expected a compiler diagnostic, got {proc.stderr!r}")
        self.record_diagnostic(name, proc.stderr)
        self.checks.append({"case": name, "app": "check", "exit": proc.returncode})
        self.log(f"PASS {name} | compiler rejected source with exit {proc.returncode}")


def wc_tests(run):
    corpus = b"".join((ROOT / f).read_bytes().replace(b"\r\n", b"\n") for f in CORPUS)
    samples = {
        "empty": b"", "controls": b"\x00\xff x\tz\n\n\x0b\r\x0cno-final-newline",
        "binary": bytes(range(256)) * 5, "source": corpus,
    }
    for name, data in samples.items():
        counts = [data.count(b"\n"), len(data.split()), len(data)]
        expected = "".join(f"{n}\n" for n in counts).encode()
        result = run.check(f"wc/{name}", "wc", data, expected)
    # Replay against the system wc when a POSIX version is available.
    utility = shutil.which("wc") if os.name == "posix" else None
    if utility:
        native = run.invoke([utility, "-l", "-w", "-c"], corpus, env=dict(os.environ, LC_ALL="C"))
        require(native.returncode == 0 and list(map(int, native.stdout.split())) == counts,
                "POSIX wc disagrees on the source corpus")
        run.log(f"PASS POSIX wc -l -w -c | {native.stdout.decode().strip()}")
    run.save("wc-input.txt", corpus)
    run.save("wc-output.txt", result)
    run.stats["wc"] = {"files": CORPUS, "input_sha256": digest(corpus), "counts": counts,
                       "posix_wc_checked": bool(utility)}
    return corpus


def reference_encode(data):
    out = bytearray()
    for value, group in groupby(data):
        length = len(list(group))
        full, remaining = divmod(length, 255)
        out.extend(bytes([255, value]) * full)
        if remaining:
            out.extend([remaining, value])
    return bytes(out)


def rle_tests(run, corpus):
    rng = random.Random(SEED)
    samples = {
        "empty": b"", "single": b"\xff",
        "boundaries": b"".join(bytes([v]) * n for v, n in enumerate([254, 255, 256, 510, 511])),
        "all-values": bytes(range(256)) * 3,
        "random": bytes(rng.randrange(256) for _ in range(32768)),
        "long": b"\x00" * 65536 + b"\xff" * 65536,
        "source": corpus,
        "sample": b"\x00\x00\x00\xff\xffAA\x1a\r\n",
    }
    for name, data in samples.items():
        encoded = run.check(f"encode/{name}", "rle_encode", data, reference_encode(data))
        decoded = run.check(f"decode/{name}", "rle_decode", encoded, data)
        if name == "sample":
            run.save("rle-sample.txt", f"input   {data.hex(' ')}\nencoded {encoded.hex(' ')}\n"
                     f"decoded {decoded.hex(' ')}\n")
    run.check("decode/orphan", "rle_decode", b"\xff", b"", 2)
    run.check("decode/zero", "rle_decode", b"\x00\xff", b"", 2)
    run.check("decode/truncated-tail", "rle_decode", b"\x03x\x02", b"xxx", 2)


def shortest(lines):
    """Distance oracle using Dijkstra on row/column pairs, independent of queue order."""
    start = next((r, row.index("S")) for r, row in enumerate(lines) if "S" in row)
    heap = [(0, start)]
    visited = set()
    while heap:
        distance, cell = heapq.heappop(heap)
        if cell in visited:
            continue
        visited.add(cell)
        r, c = cell
        if lines[r][c] == "G":
            return start, distance
        for y, x in ((r-1, c), (r, c-1), (r+1, c), (r, c+1)):
            if 0 <= y < len(lines) and 0 <= x < len(lines[y]) and lines[y][x] != "#":
                heapq.heappush(heap, (distance + 1, (y, x)))
    return start, None


def maze_tests(run):
    samples = {
        "sample": b"S..#....\n##.#.##.\n...#...#\n.#####.#\n......G#\n",
        "tie": b"S.\r\n.G\r\n", "blocked": b"S#G", "one-column": b"G\n.\n.\nS",
        "one-row": b"G..S", "row-wrap": b"#S\nG#", "max-size": (
            b"S" + b"." * 127 + b"\n" + (b"." * 128 + b"\n") * 126 + b"." * 127 + b"G\n"),
    }
    rng = random.Random(SEED)
    for i in range(16):
        height, width = rng.randrange(4, 40), rng.randrange(4, 60)
        grid = [bytearray(rng.choices(b".#", weights=(7, 3), k=width)) for _ in range(height)]
        grid[0][0], grid[-1][-1] = ord("S"), ord("G")
        samples[f"random-{i}"] = b"\n".join(grid)
    directions = {"R": (0, 1), "D": (1, 0), "L": (0, -1), "U": (-1, 0)}
    for name, data in samples.items():
        lines = data.decode("ascii").splitlines()
        (r, c), distance = shortest(lines)
        if distance is None:
            run.check(f"maze/{name}", "route", data, b"", 3)
            continue
        output = run.check(f"maze/{name}", "route", data)
        length, moves, end = output.decode("ascii").split("\n")
        require(not end and int(length) == distance == len(moves), f"{name}: path length")
        for move in moves:
            dy, dx = directions[move]
            r, c = r + dy, c + dx
            require(0 <= r < len(lines) and 0 <= c < len(lines[r]) and lines[r][c] != "#",
                    f"{name}: illegal move")
        require(lines[r][c] == "G", f"{name}: missed goal")
        if name == "tie":
            require(moves == "RD", "unexpected tie order")
        if name == "sample":
            run.save("maze-input.txt", data)
            run.save("maze-output.txt", output)
    for i, malformed in enumerate([b"", b"S", b"GG", b"SSG", b"S?G", b"S.\nG",
                                   b"S\rG", b"S\n\nG", b"S" + b"."*127 + b"G",
                                   b"S\n" + b".\n"*127 + b"G\n"]):
        run.check(f"maze/malformed-{i}", "route", malformed, b"", 2)


def language_tests(run):
    run.check("signed/truncation", "limits", b"\x00",
              b"9223372036854775807\n-9223372036854775808\n-2\n-1\n-2\n1\n-9223372036854775808\n10\n")
    run.check("boolean/short-circuit", "limits", b"\x0c", b"short circuit\n")
    for index, name in enumerate(["add", "sub", "mul", "div", "remainder", "negation",
                                  "zero-div", "zero-mod", "index-negative", "index-past", "depth"], 1):
        run.check(f"trap/{name}", "limits", bytes([index]), b"", 70)
    run.check("budget/small", "exhaust", b"\x01", b"0\n")
    run.check("budget/exhausted", "exhaust", b"\xff", b"", 70)
    main = "fn main() -> int { return 0; }"
    for name, text in {
        "missing-budget": main, "zero-budget": "budget 0; " + main,
        "oversize-budget": "budget 1000000000001; " + main,
        "no-entry": "budget 5; fn f() -> int { return 0; }",
    }.items():
        run.reject("reject/" + name, text)
    for name, body in {
        "input": "return read();", "output": "print(0); return 0;", "system": "return pid();",
        "variable": "return unknown;", "bad-return": "return true;",
        "condition": "if (1) { return 1; } return 0;",
        "assignment": "let n: int = 1; n = false; return n;",
        "scope": "if (true) { let z: int = 4; } return z;",
        "wide-int": "return 9223372036854775808;",
        "wrong-arity": "return main(1);",
        "syntax": "let x: int = ; return 0;",
    }.items():
        run.reject("reject/" + name, "budget 50; fn main() -> int { " + body + " }")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, type=Path)
    out = parser.parse_args().out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    start = time.monotonic()
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        run = Run(out, Path(tmp))
        run.stats["passed"] = False
        try:
            for app in ("wc", "rle_encode", "rle_decode", "route"):
                run.build(f"native/apps/{app}.lsh")
            for program in ("limits", "exhaust"):
                run.build(f"native/tests/{program}.lsh")
            corpus = wc_tests(run)
            rle_tests(run, corpus)
            maze_tests(run)
            language_tests(run)
            run.stats["passed"] = True
            run.log(f"PASS {len(run.checks)} application and language checks")
        finally:
            run.stats["elapsed_seconds_including_builds"] = round(time.monotonic() - start, 3)
            run.stats["check_count"] = len(run.checks)
            run.save("transcript.txt", "\n".join(run.transcript) + "\n")
            run.save("diagnostics.txt", "\n".join(run.diagnostics))
            run.save("summary.json", json.dumps(run.stats, indent=2) + "\n")


if __name__ == "__main__":
    main()

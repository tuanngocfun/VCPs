"""Fixed workload suite. Generate and check all reference data outside timed regions."""
import hashlib
import json
from pathlib import Path
import random
import struct
import sys

import compute
import streams

ROOT = Path(__file__).resolve().parents[1]
SCALE = ROOT / "evidence/scale"
N = 262144


def sha(buf):
    return hashlib.sha256(buf).hexdigest()


def mnist(cache, existing):
    if existing is not None:
        stream = existing.read_bytes()
    else:
        # Reuse the pinned public MNIST download and IDX checks.
        sys.path.insert(0, str(ROOT / "native"))
        from mnist.run import DATA, TEST, TRAIN, download, split
        import numpy as np
        for file in DATA:
            download(cache, file)
        x, y = split(cache, "train", TRAIN)
        queries, _ = split(cache, "t10k", TEST)
        stream = np.column_stack((y, x)).tobytes() + queries.tobytes()
    prior = json.loads((SCALE / "summary.json").read_bytes())
    if sha(stream) != prior["streams_sha256"]["1"]:
        raise ValueError("MNIST input mismatch")
    original = (ROOT / "evidence/native/ubuntu-local/raw.u8").read_bytes()
    larger = (SCALE / "models/k16.u8").read_bytes()
    if (sha(original) != prior["programs"]["original"]["stdout_sha256"] or
            sha(larger) != prior["programs"]["k16"]["stdout_sha256"]):
        raise ValueError("model or prediction archive mismatch")
    yield "centroid", "train-test", stream, original, 70000, "image"
    query_start = 60000 * 785
    inp = larger[:125440] + stream[query_start:query_start + 1000*784]
    yield "classify", "predict", inp, larger[125440:126440], 1000, "query"


def fibonacci(n):
    # Linear oracle for the recursive workload.
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return f"{a}\n".encode()


def cases(cache, existing):
    yield from streams.cases()
    yield from compute.cases()
    for n in (26, 33):
        yield "fib", str(n), bytes([n]), fibonacci(n), 2*int(fibonacci(n+1))-1, "tree node"
    layout = struct.Struct(f"<{N}H")
    rng = random.Random(7102027)
    for name, values in (("ordered", [i // 4 for i in range(N)]),
                         ("random", [rng.getrandbits(16) for _ in range(N)]),
                         ("few", [rng.getrandbits(3) for _ in range(N)])):
        yield "sort", name, layout.pack(*values), layout.pack(*sorted(values)), N, "key"
    yield from mnist(cache, existing)


def edges():
    for program, tag, data, expected, _, _ in streams.edge_cases():
        yield program, tag, data, expected, 0
    for n in (0, 1, 2, 9):
        yield "fib", f"n{n}", bytes([n]), fibonacci(n), 0
    for tag, data in (("empty", b""), ("outside", b"\x24"), ("trailing", b"\x05\x01")):
        yield "fib", tag, data, b"", 2
    yield "sort", "truncated", bytes(13), b"", 2
    yield "sort", "trailing", bytes(2*N+1), b"", 2
    yield "centroid", "badlabel", b"\x0a", b"", 10
    yield "centroid", "truncated", bytes(780), b"", 11
    yield "classify", "truncated", bytes(125439), b"", 11
    yield "classify", "noqueries", bytes(125440), b"", 13
    yield "classify", "allties", bytes(125440 + 1000*784), bytes(1000), 0

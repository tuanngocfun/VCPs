"""Paired comparison of three distance loops with identical learned output."""
import argparse
import json
from pathlib import Path
from statistics import median

from experiment import ROOT, exercise, invoke, require, sha

# Orders are fixed independently of labels. Center-out visits rows 13,14,12,15,...,0,27.
ORDERS = {
    "rows": "row",
    "middle": "(13 + (row % 2) * row - row / 2)",
}


def variant(source, name):
    partial = Path(__file__).with_name("partial.lsh.in").read_text(encoding="ascii")
    definition = partial.replace("@ROW@", ORDERS[name])
    start = source.index("fn squaredDistance(")
    end = source.index("fn update()", start)
    source = source[:start] + definition + "\n" + source[end:]
    expr = "let distance: int = squaredDistance(id);"
    require(source.count(expr) == 2 and "squaredDistance" not in source.replace(expr, ""),
            "expected exactly two comparison sites")
    return source.replace(expr, "let distance: int = candidateDistance(id, minimum);")


def compile_variant(binary, path, stream, expected_size):
    analysis = json.loads(invoke("bound", path))
    require(analysis["proven"] and analysis["read_bound"] == stream.stat().st_size + 1
            and analysis["write_bound"] == expected_size, "wrong stream bounds")
    invoke("build", "--meter", "--require-bound", path, "-o", binary)
    return {"source_sha256": sha(path.read_bytes()), "bound": analysis, "measurements": []}


def compare(out):
    work = out / "work"
    stream = work / "input3.u8"
    expected = (work / "k16.u8").read_bytes()
    base = json.loads((out / "summary.json").read_bytes())
    require(sha(expected) == base["programs"]["k16"]["stdout_sha256"]
            and sha(stream.read_bytes()) == base["streams_sha256"]["3"], "wrong baseline files")
    original = (work / "k16.lsh").read_text(encoding="ascii")
    arms = {}
    for name in ("full", *ORDERS):
        program = original if name == "full" else variant(original, name)
        path = work / f"{name}.lsh"
        path.write_text(program, encoding="ascii")
        arms[name] = compile_variant(work / name, path, stream, len(expected))
        function = "squaredDistance" if name == "full" else "candidateDistance"
        require(arms[name]["bound"]["functions"][function]["invocations"] == 3520000,
                f"{name}: wrong candidate count")
    names = list(arms)
    for index in range(4):
        start = max(0, index - 1)
        for name in names[start:] + names[:start]:
            exercise(work, name, stream, expected, arms[name], index)
    for name, arm in arms.items():
        arm["median_ms"] = median(t["ms"] for t in arm["measurements"][1:])
        print(f"{name} median {arm['median_ms']:.3f} ms, work {arm['measured_work']}")
    require(arms["full"]["measured_work"] == base["programs"]["k16"]["measured_work"],
            "full evaluation changed")
    (out / "pruning.json").write_text(json.dumps(arms, indent=2) + "\n", encoding="ascii")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "build/scale")
    compare(parser.parse_args().out.resolve())

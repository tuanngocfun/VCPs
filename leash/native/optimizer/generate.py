"""Generate a finite family of Leash programs. Validation is a separate pass."""
from pathlib import Path

from frontend import Parser

HERE = Path(__file__).resolve().parents[1]


def instantiate(k, budget):
    if type(k) is not int or not 1 <= k <= 16:
        raise ValueError("templates per class must be in [1,16]")
    if type(budget) is not int or not 1 <= budget <= 10**12:
        raise ValueError("invalid budget")
    text = (HERE / "scale/prototypes.lsh.in").read_text(encoding="ascii")
    return (text.replace("@K@", str(k)).replace("@CENTERS@", str(10*k))
            .replace("@SIZE@", str(7840*k))
            .replace("budget 1000000000000;", f"budget {budget};"))


def grouped(body, width, flat):
    if width == 1:
        return body
    counter, pixels, start, spaces = (("pixel", 784, "0", 4) if flat
                                      else ("col", 28, "first", 8))
    indent = " " * spaces
    begin = body.index(f"{indent}let {counter}: int = 0;")
    end = body.index(f"\n{indent}}}", begin) + spaces + 2
    lines = ["let group: int = 0;", f"while (group < {pixels // width}) {{",
             f"    let i: int = {start} + group * {width};"]
    for lane in range(width):
        lines.append(f"    let d{lane}: int = image[i + {lane}] - centers[base + i + {lane}];")
        lines.append(f"    distance = distance + d{lane} * d{lane};")
    lines.extend(["    group = group + 1;", "}"])
    return body[:begin] + "\n".join(indent + line for line in lines) + body[end:]


def generate(original):
    # Only this recognized source family may use the partial-distance rule.
    from .validate import validate
    identity = validate(original, original)
    source = instantiate(identity["k"], Parser(original).program().budget)
    head = source.index("fn squaredDistance(")
    tail = source.index("fn update()")
    partial = (HERE / "scale/partial.lsh.in").read_text(encoding="ascii")
    programs = {}
    for order, index in (("full", None), ("rows", "row"),
                         ("middle", "(13 + (row % 2) * row - row / 2)")):
        body, rest = source[head:tail], source[tail:]
        if index is not None:
            body = partial.replace("@ROW@", index) + "\n"
            rest = rest.replace("squaredDistance(id)", "candidateDistance(id, minimum)")
        for width in (1, 4, 14):
            variant = grouped(body, width, index is None)
            programs[f"{order}-{width}"] = source[:head] + variant + rest
    return programs

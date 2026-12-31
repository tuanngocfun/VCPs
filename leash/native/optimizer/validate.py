"""Validate Leash's restricted distance rewrites without importing the generator.

The pinned classifier, Leash frontend, metering rules and native lowering are
trusted. The comparison preserves the model and predictions when computational
limits are ignored. A caller must check the new work bound before deployment.
"""
from hashlib import sha256
from pathlib import Path

from bounds import Unknown, analyze
from frontend import Checker, Parser, lex


# A change to the surrounding program needs fresh reasoning about values,
# call sites and work. Normalize checkout line endings before checking it.
TEMPLATE = Path(__file__).resolve().parents[1] / "scale/prototypes.lsh.in"
TEMPLATE_SHA256 = "32611a330698671ca629150c8ccedca7105c77843b9bcf04bd3eb380cc00da7d"
PIXELS = 28 * 28


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def tokens(text):
    return [t.text for t in lex(text)][:-1]


def reference(text):
    """Recognize only the three-pass classifier, including the original budget."""
    program = Parser(text).program()
    Checker(program).check()
    k, remainder = divmod(program.arrays.get("counts", 0), 10)
    require(not remainder and 1 <= k <= 16, "unsupported number of templates")
    source = TEMPLATE.read_text(encoding="ascii")
    require(sha256(source.encode("ascii")).hexdigest() == TEMPLATE_SHA256,
            "classifier template changed since validation")
    source = (source.replace("@K@", str(k)).replace("@CENTERS@", str(10 * k))
              .replace("@SIZE@", str(10 * k * PIXELS))
              .replace("budget 1000000000000;", f"budget {program.budget};"))
    require(tokens(text) == tokens(source), "unsupported classifier source")
    return k, source


class Kernel:
    """Consume the candidate's complete instruction sequence, including effects."""

    def __init__(self, words):
        self.words = iter(words)
        self.word = next(self.words, None)

    def take(self):
        word = self.word
        self.word = next(self.words, None)
        return word

    def expect(self, snippet):
        for expected in tokens(snippet):
            actual = self.take()
            require(actual == expected, f"distance rewrite expected {expected!r}, got {actual!r}")

    def number(self):
        word = self.take()
        require(word and word.isdecimal() and len(word) <= 3, "invalid loop constant")
        return int(word)

    def columns(self, early):
        # Parse the finite column schedule from the program itself. Both array
        # addresses must use the same index and every term must be a square.
        self.expect("let")
        if self.word != "group":
            name, index = ("col", "first + col") if early else ("pixel", "pixel")
            self.expect(f"{name}: int = 0; while ({name} <")
            count = self.number()
            self.expect(f") {{ let delta: int = image[{index}] - centers[base + {index}];")
            self.expect(f"distance = distance + delta * delta; {name} = {name} + 1; }}")
            return 1, range(count)

        self.expect("group: int = 0; while (group <")
        count = self.number()
        self.expect(") { let i: int =")
        self.expect("first" if early else "0")
        self.expect("+ group *")
        width = self.number()
        require(width in (4, 14), "unsupported group width")
        self.expect(";")
        offsets = []
        for j in range(width):
            self.expect(f"let d{j}: int = image[i +")
            offset = self.number()
            self.expect(f"] - centers[base + i + {offset}]; distance = distance + d{j} * d{j};")
            offsets.append(offset)
        self.expect("group = group + 1; }")
        require(offsets == list(range(width)), "invalid lane order")
        return width, [g * width + offset for g in range(count) for offset in offsets]

    def check(self, early):
        if early:
            self.expect("fn candidateDistance(id: int, incumbent: int) -> int {")
        else:
            self.expect("fn squaredDistance(id: int) -> int {")
        self.expect("let base: int = id * 784; let distance: int = 0;")
        order, starts = "full", [0]
        if early:
            self.expect("let row: int = 0; while (row < 28) { let first: int =")
            if self.word == "row":
                self.expect("row")
                order, rows = "rows", range(28)
            else:
                self.expect("(13 + (row % 2) * row - row / 2)")
                # Leash's row is nonnegative, so integer division rounds down.
                rows = [13 + (r % 2) * r - r // 2 for r in range(28)]
                order = "middle"
            self.expect("* 28;")
            starts = [28 * r for r in rows]
        width, columns = self.columns(early)
        if early:
            self.expect("if (distance >= incumbent) { return distance; } row = row + 1; }")
        self.expect("return distance; }")
        require(self.word is None, "extra statements in candidate")
        require(len(starts) * len(columns) == PIXELS, "incorrect pixel count")
        addresses = [start + col for start in starts for col in columns]
        require(sorted(addresses) == list(range(PIXELS)), "distance misses or repeats a pixel")
        return order, width


def work(k, early, width):
    """Hand count the fixed program, separate from the compiler's AST analysis."""
    def loop(n, body):
        # Initialization plus final test, then test, body and increment per trip.
        return 2 + n * (body + 2)

    train, test = 60_000, 10_000
    centers, cells = 10 * k, 10 * k * PIXELS
    copy = loop(PIXELS, 1)
    read_image = loop(PIXELS, 3) + 1
    seed = loop(train, 6 + copy) + loop(10, 1) + 1
    update = (loop(centers, 1) + loop(cells, 1) + loop(train, 8 + loop(k, 5) + copy)
              + loop(cells, 3) + 1)
    predict = 2 + loop(centers, 4) + 1
    main = 2 + loop(2, 2) + loop(cells, 1) + loop(test, 3) + 2

    # The grouped body adds one index computation and two statements per lane.
    # At most one return executes, including for the early-abandoning schedules.
    terms = 28 if early else PIXELS
    inner = loop(terms // width, 2 if width == 1 else 1 + 2 * width)
    distance = 2 + (loop(28, inner + 2) if early else inner) + 1
    calls = 2 * train * k + test * centers
    return (main + seed + 2 * update + test * predict
            + (3 * train + test) * read_image + calls * distance)


def validate(original: str, candidate: str) -> dict:
    """Check a source pair, returning a certificate even for a budget refusal."""
    try:
        k, source = reference(original)
        program = Parser(candidate).program()
        Checker(program).check()
        early = "candidateDistance" in program.functions
        # Only two call sites may change. Each consumes the result solely under
        # a strict improvement guard. A losing partial sum cannot later win.
        before, rest = source.split("fn squaredDistance(")
        after = "fn update()" + rest.split("fn update()")[1]
        if early:
            after = after.replace("squaredDistance(id)", "candidateDistance(id, minimum)")
        words, prefix, suffix = tokens(candidate), tokens(before), tokens(after)
        require(words[:len(prefix)] == prefix and words[-len(suffix):] == suffix,
                "classifier context, call sites or budget changed")
        order, width = Kernel(words[len(prefix):-len(suffix)]).check(early)
        bound = work(k, early, width)
        analysis = analyze(program, {})
        require(analysis["work_bound"] == bound and analysis["call_depth_bound"] == 3
                and analysis["read_bound"] == 149_140_001
                and analysis["write_bound"] == 10 * k * PIXELS + 10_000
                and analysis["proven"] == (bound <= program.budget),
                "compiler and independent count disagree")
    except (Unknown, RecursionError) as exc:
        raise ValueError("unsupported optimizer input") from exc

    # All inputs are bytes. Seeded values and rounded means of nonempty
    # clusters stay in [0,255], and empty clusters preserve their values.
    # No partial sum can overflow int64 in any order of the 784 terms.
    return {"order": order, "width": width, "k": k, "pixels": PIXELS,
            "bound": bound, "max_distance": PIXELS * 255 * 255}

"""Deterministic streaming inputs and independent, byte-exact output oracles.

Each case yields program, variant, stdin, stdout, byte count and unit. The
timed cases vary input length, packet density or histogram bin locality.
Edge cases are correctness checks and should be excluded from timing tables.
"""
from collections import Counter
import random
import re


KIB = 1024
MIB = 1024 * KIB
# The first byte plus at most 254 identical bytes. DOTALL includes linefeeds.
_PACKET = re.compile(rb"(.)\1{0,254}", re.DOTALL)


def _wc(data):
    # On bytes, \S excludes exactly 9 through 13 and 32.
    words = sum(1 for _ in re.finditer(rb"\S+", data))
    lines = data.count(b"\n")
    return f"{lines}\n{words}\n{len(data)}\n".encode("ascii")


def _rle(data):
    packets = bytearray()
    for match in _PACKET.finditer(data):
        packets.append(match.end() - match.start())
        packets.append(data[match.start()])
    return bytes(packets)


def _hist(data):
    freq = Counter(data)
    return "".join(f"{freq[i]}\n" for i in range(256)).encode("ascii")


_ORACLES = {"wc": _wc, "rle": _rle, "hist": _hist}


def _case(program, variant, data):
    return program, variant, data, _ORACLES[program](data), len(data), "byte"


def cases():
    # Each length repeats the identical 1 KiB tile. Word state survives tile
    # and read boundaries, including where the tile ends inside a word.
    phrase = ("Leash\tcounts  white space\r\n"
              "Việt Nam\vSố 42\f漢字\u00a0word\x00byte\n").encode("utf-8")
    tile = (phrase * (KIB // len(phrase) + 1))[:KIB]
    for label, copies in (("tiny", 1), ("medium", 1024), ("large", 8192)):
        yield _case("wc", label, tile * copies)

    # 4,096-byte runs force repeated splits at 255. Alternating input always
    # expands 2x, while independent uniform bytes occasionally form short runs.
    yield _case("rle", "long", (b"\0" * 4096 + b"\xff" * 4096) * 256)
    yield _case("rle", "alternating", b"\0\xff" * MIB)
    yield _case("rle", "random", random.Random(20270101).randbytes(2 * MIB))

    yield _case("hist", "zeros", bytes(4 * MIB))
    bins = list(range(256)) * 64
    random.Random(20270102).shuffle(bins)
    yield _case("hist", "uniform", bytes(bins) * 256)


def edge_cases():
    for program in _ORACLES:
        yield _case(program, "empty", b"")
        yield _case(program, "allbytes", bytes(range(256)))
    yield _case("wc", "whitespace", b" \t\r\n\f\v \r\n")
    yield _case("wc", "unfinished", b"\x00 one\x0btwo\xc2\xa0three")
    yield _case("wc", "carry", b"x" * 65537 + b"\nend")
    yield _case("rle", "single", b"\x00")
    for n in (254, 255, 256, 510, 511):
        yield _case("rle", f"run{n}", b"\xff" * n)
    yield _case("rle", "carry", b"\x01" * 65530 + b"\n" * 255 + b"\0")
    # Last block leaves a partial packet buffer after a complete flush.
    yield _case("rle", "flush", b"xy" * 4097)
    yield _case("hist", "skew", bytes(65537) + b"\x01\xff\xff")

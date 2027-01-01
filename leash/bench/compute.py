"""Deterministic stdin and independent expected stdout for the compute workloads.

All inputs, generation, shuffling and reference computations precede timing.
Each executable reads one case and writes its entire result. Timings include
stream decoding, array initialization and encoding. Arithmetic fits signed i64.
"""
from operator import mul
from random import Random


def _dense():
    """Two row-major 256x256 u8 matrices. Return every i64 product as u24 LE.

    A MAC is one product added into an accumulator. The largest possible
    element is 256*255**2 = 16,646,400, so the encoding is lossless.
    """
    side = 256
    data = Random(43001).randbytes(2 * side**2)
    # Row-by-column reference, unlike the programs' row-update traversal.
    columns = [data[side**2 + j::side] for j in range(side)]
    result = bytearray()
    for start in range(0, side**2, side):
        row = data[start:start + side]
        for column in columns:
            result.extend(sum(map(mul, row, column)).to_bytes(3, "little"))
    return "matmul", "dense", data, bytes(result), side**3, "MAC"


def _smooth():
    """256x256 u8. Simultaneous floor mean of self and four direct neighbors.

    Outside values stay zero. A pixel unit counts one interior update in
    one pass, including the four edges of the original image.
    """
    side, passes = 256, 64
    data = Random(43002).randbytes(side**2)
    image = [data[k:k + side] for k in range(0, len(data), side)]
    border = bytes(side)
    # Build fresh byte rows at each step, using explicit neighbor slices.
    for _ in range(passes):
        rows = [border, *image, border]
        image = []
        for y in range(1, side + 1):
            row = rows[y]
            neighbors = zip(row, rows[y - 1], rows[y + 1],
                            b"\0" + row[:-1], row[1:] + b"\0")
            image.append(bytes(sum(group) // 5 for group in neighbors))
    return "stencil", "smooth", data, b"".join(image), passes * side**2, "pixel"


def _chase(variant, nodes, block):
    """Flag 0/1 selects 2048/1048576 u24 LE successors. Start at index 0.

    A single cycle covers the whole table. The compact layout fits 16 KiB
    of i64 successors. Both larger cases decode the same 3 MiB of links into
    8 MiB of logical i64 storage. Blocked shuffles within each contiguous
    2048-node block before moving to the next. Wide shuffles globally.
    Lua table storage may cost more. The l1 and wide timings also differ
    in input volume, so use blocked vs wide to isolate locality more closely.
    """
    rng = Random(43003)
    visits = 4_194_304
    order = [0]
    for start in range(0, nodes, block):
        group = list(range(max(1, start), start + block))
        rng.shuffle(group)
        order.extend(group)
    data = bytearray(1 + 3 * nodes)
    data[0] = int(nodes > 2048)
    # The edge back to zero is already present in the zeroed bytearray.
    # The independent oracle uses the original permutation, never its links.
    # Each cycle ends on node zero and its length is a multiple of 256, so
    # the position weights repeat exactly at each new cycle.
    total = 0
    previous = 0
    for step, node in enumerate(order[1:]):
        offset = 1 + 3 * previous
        data[offset:offset + 3] = node.to_bytes(3, "little")
        total += node * (1 + step % 256)
        previous = node
    total *= visits // nodes
    return "chase", variant, bytes(data), f"{total}\n".encode("ascii"), visits, "load"


def cases():
    """Yield (program, variant, stdin, expected stdout, operations, unit)."""
    yield _dense()
    yield _smooth()
    yield _chase("l1", 2048, 2048)
    yield _chase("blocked", 1_048_576, 2048)
    yield _chase("wide", 1_048_576, 1_048_576)

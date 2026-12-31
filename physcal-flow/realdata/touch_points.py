"""Extract held calibration touches from a Linux tablet log, without changing it.

Touch C00 through C19 in order before starting the phone. After stopping it,
touch C00, C04, C15 and C19 in that order. Lift fully between contacts.
For D3 or D9 use --day-one and stop after the first 20. For D9, also
supply the D3 point file via --baseline.
"""
import argparse
import csv
import math
from pathlib import Path
from statistics import median

POINTS = [(x,y) for y in (-38,-13,13,38) for x in (-44,-22,0,22,44)]
CORNERS = (0,4,15,19)
TEST = {1,3,6,8,11,13,16,18}
HEADER = ("when","point_id","paper_x_mm","paper_y_mm","x_count","y_count","role")


def validate_roster(rows, *, camera=False):
    """Enforce the printed IDs and independent 12/8 split before calibration."""
    expected = {("before", f"C{i:02d}"): "test" if i in TEST else "fit" for i in range(20)}
    for i in (range(20) if camera else CORNERS):
        expected["after", f"C{i:02d}"] = "test" if not camera or i in TEST else "fit"
    for row in rows:
        key = (row.get("when"), row.get("point_id"))
        if key not in expected or row.get("role") != expected.pop(key):
            raise ValueError("Unexpected or repeated calibration point, or changed fit/test role")
    if expected:
        raise ValueError("Missing calibration points")


def extract(events, bars, *, day_one=False):
    if len(bars) != 2 or not all(math.isfinite(b) and b>0 for b in bars):
        raise ValueError("Measure horizontal and vertical bars")
    contacts = []
    stroke = []
    prev = None
    for row in events:
        t = int(row["event_ns"])
        if prev is not None and t <= prev:
            raise ValueError("Invalid clock order")
        prev = t
        if int(row["pressure"])>0:
            stroke.append((t,int(row["x_count"]),int(row["y_count"])))
        elif stroke:
            contacts.append(stroke)
            stroke = []
    if day_one and (stroke or len(contacts) != 20):
        raise ValueError("Day one requires exactly 20 complete calibration touches")
    if not day_one and (stroke or len(contacts)<24+18):
        raise ValueError("Expected 24 complete calibration touches and at least 18 taps")
    out = []
    groups = [("before",range(20),contacts[:20])]
    if not day_one:
        groups.append(("after",CORNERS,contacts[-4:]))
    for when,indices,points in groups:
        for i,held in zip(indices,points,strict=True):
            lo,hi = held[0][0],held[-1][0]
            if hi-lo < 500_000_000 or max(b[0]-a[0] for a,b in zip(held,held[1:]))>20_000_000:
                raise ValueError(f"Short or interrupted touch at {when} C{i:02d}")
            core = [s for s in held if lo+100_000_000 <= s[0] <= hi-100_000_000]
            x,y = POINTS[i]
            out.append((when,f"C{i:02d}",x*bars[0]/100,y*bars[1]/100,
                        round(median(s[1] for s in core)),round(median(s[2] for s in core)),
                        "test" if i in TEST or when=="after" else "fit"))
    return out


def residuals(points):
    """Return eight held-out XY residual vectors in page mm after a 12-point fit."""
    import numpy as np
    if len(points) != 20 or any(
        len(r) != len(HEADER) or r[0] != "before" or r[1] != f"C{i:02d}"
        or r[6] != ("test" if i in TEST else "fit") for i, r in enumerate(points)
    ):
        raise ValueError("Expected the ordered 20 day-one points and original split")
    a = np.asarray([r[2:6] for r in points], dtype=float)
    if not np.isfinite(a).all():
        raise ValueError("Missing or nonfinite point")
    fit = np.array([i not in TEST for i in range(20)])
    page = a[:, :2]
    counts = np.c_[a[:, 2:], np.ones(len(a))]
    coeff, _, rank, _ = np.linalg.lstsq(counts[fit], page[fit], rcond=None)
    if rank != 3 or np.linalg.matrix_rank(coeff[:2]) != 2:
        raise ValueError("Degenerate calibration")
    return counts[~fit] @ coeff - page[~fit]


def day_metrics(points, baseline=None):
    import numpy as np
    errors = residuals(points)
    distance = np.linalg.norm(errors, axis=1)
    result = dict(median_mm=float(np.median(distance)), p95_mm=float(np.quantile(distance, .95)))
    if baseline is not None:
        change = np.linalg.norm(errors - residuals(baseline), axis=1)
        result["change_mm"] = float(np.median(change))
    return result


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("tablet",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--bars-mm",nargs=2,type=float,required=True,metavar=("HORIZONTAL","VERTICAL"))
    p.add_argument("--day-one", action="store_true", help="Standalone 20 holds for D3/D9")
    p.add_argument("--baseline", type=Path, help="D3 crosses CSV for the D9 comparison")
    a=p.parse_args()
    if a.baseline and (not a.day_one or a.baseline.samefile(a.tablet)):
        p.error("--baseline requires --day-one and a separate D3 crosses CSV")
    with a.tablet.open(newline="") as f:
        points = extract(csv.DictReader(f),a.bars_mm,day_one=a.day_one)
    if a.day_one:
        import json
        baseline = None
        if a.baseline:
            with a.baseline.open(newline="") as f:
                rows = csv.reader(f)
                if tuple(next(rows, ())) != HEADER:
                    p.error("Expected a D3 crosses CSV")
                baseline = list(rows)
        metrics = day_metrics(points, baseline)
    with a.output.open("x",newline="") as f:
        csv.writer(f).writerows([HEADER,*points])
    if a.day_one:
        print(json.dumps(metrics, allow_nan=False))
    else:
        print("Verify the 20 initial and four repeated points against the recorded order.")

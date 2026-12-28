"""Extract held calibration touches from a Linux tablet log, without changing it.

Touch C00 through C19 in order before starting the phone. After stopping it,
touch C00, C04, C15 and C19 in that order. Lift fully between contacts.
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


def extract(events, bars):
    if not all(math.isfinite(b) and b>0 for b in bars):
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
    if stroke or len(contacts)<24+18:
        raise ValueError("Expected 24 complete calibration touches and at least 18 taps")
    out = []
    for when,indices,points in (("before",range(20),contacts[:20]),("after",CORNERS,contacts[-4:])):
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


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("tablet",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--bars-mm",nargs=2,type=float,required=True,metavar=("HORIZONTAL","VERTICAL"))
    a=p.parse_args()
    with a.tablet.open(newline="") as f:
        points = extract(csv.DictReader(f),a.bars_mm)
    with a.output.open("x",newline="") as f:
        csv.writer(f).writerows([HEADER,*points])
    print("Verify the 20 initial and four repeated points against the recorded order.")

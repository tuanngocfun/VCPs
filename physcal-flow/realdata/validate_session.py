"""Check recorded sessions against DATA_SPEC.md. Everything is recomputed from the files; no quality number is taken on trust.

  python validate_session.py SESSION_DIR [SESSION_DIR ...] [--splits splits.json] [--json qa.json]

Every check gives PASS, FAIL or OPEN. OPEN means that a step is still to be done, for example the second person's marks.
NOTE is a number for the report. It never decides anything, so that no person is dropped because a method works badly for them.
Exit code 0: everything passes and nothing is open. 1: something failed. 2: nothing failed, but something is open.
The checks never look at a model's output.
"""
import argparse
import csv
import hashlib
import json
import sys
import wave
from collections import Counter
from pathlib import Path

import cv2
import jsonschema
import numpy as np
from scipy.optimize import least_squares
from scipy.signal import butter, find_peaks, medfilt, savgol_filter, sosfiltfilt

if __package__:
    from . import review_evidence, day_one, touch_points
else:
    import review_evidence, day_one, touch_points

HERE = Path(__file__).parent

# take: card, view, marks on the pen, words, shuffled strings, digit strings (DATA_SPEC.md, section 5)
TAKES = {"T00": ("none", "A", True, 2, 2, 0), "T01": ("barrier", "A", True, 8, 8, 4), "T02": ("barrier", "A", True, 8, 8, 4),
         "T03": ("barrier", "A", False, 10, 10, 0), "T04": ("barrier", "B", True, 10, 10, 0)}
NEEDED = {"rehearsal": ("T00", "T01"), "self": ("T00", "T01"), "pilot": tuple(TAKES), "main": tuple(TAKES)}
DAY_FILES = ("take.json", "frames.csv", "tablet.csv", "audio.wav", "touch_points.csv", "items.csv")   # exist before the writer leaves
RAW_FILES = ("video.*", "audio.wav", "tablet.csv", "touch_points.csv")                                # never change after that
TIP_LABELS, TIP_PER_STRING, CHECKED_FRAMES, SECOND_SHARE, CLIPS_VIEWED = 100, 10, 40, .2, 5
SHAPE_LIMIT, STEEP = .5, 60                                                                           # mm, see shape_error(); degrees

FIX = {"V01": "correct the field; never enter 0 for something you did not measure",
       "V02": "restore the original from the second copy", "V03": "export the file again; do not write an empty one",
       "V04": "record what is missing, or count the writer as incomplete", "V05": "do the day-one tests and save the results",
       "V10": "sound clock: repeat the take", "V11": "video clock: repeat the take",
       "V12": "clock runs too fast or slow: check for a retimed or re-encoded file",
       "V13": "frames were lost: free storage, cool the phone, repeat", "V14": "tablet lost samples: check cable and load, repeat",
       "V20": "paper moved or tablet map is wrong: tape again, touch the crosses again",
       "V21": "camera moved or lens profile is wrong: fix the tripod, calibrate again", "V22": "measure the marks again with calipers",
       "V23": "move closer or use the longer lens", "V24": "move the camera round: it looks at the pen from the side",
       "V30": "the measured tip and the filmed tip disagree: do not record writers yet",
       "V31": "marks, lens or pose are wrong: measure the marks again first", "V40": "marks are covered or out of frame: move them up",
       "V41": "hidden takes must not carry tip labels", "V42": "raise the card, then repeat the take",
       "V43": "raise the card or move it closer to the page, then repeat", "V44": "both coordinates if seen (2), both empty if not (0)",
       "V45": "revise the marking guide and mark again", "V50": "lower the gain and repeat", "V51": "quieter room or closer microphone",
       "V60": "fix the string list", "V61": "string times are wrong: mark them again", "V70": "one person may appear in one split only"}
TODO = {"V02": "write SHA256SUMS when the labels are finished", "V03": "scan the sheet", "V11": "run the mark tracker",
        "V30": f"mark the tip in at least {TIP_LABELS} frames, at least {TIP_PER_STRING} in every string", "V40": "run the mark tracker", "V44": "run the mark tracker",
        "V42": f"two people view at least {CLIPS_VIEWED} clips of this take", "V60": "read the sheet and fill in written_text",
        "V45": f"a person checks {CHECKED_FRAMES} frames, a second person marks {SECOND_SHARE:.0%} of them again"}


def table(path):
    """CSV as a dictionary of arrays. Empty cells become NaN. Also returns the plain rows."""
    with open(path, newline="") as f:
        rows = list(csv.DictReader(f))
    out = {}
    for k in (rows[0].keys() if rows else ()):
        v = [r[k] for r in rows]
        try:
            out[k] = np.array([float(x) if x not in ("", None) else np.nan for x in v])
        except ValueError:
            out[k] = np.array(v)
    return out, rows


def crosses(path, *, camera=False):
    columns, rows = table(path)
    touch_points.validate_roster(rows, camera=camera)
    return columns


def points(frames, name):
    """Pixel positions of one label. NaN unless a person or tool marked it as seen (visibility 2)."""
    p = np.c_[frames[f"{name}_u"], frames[f"{name}_v"]].astype(float)
    p[frames[f"{name}_vis"] != 2] = np.nan
    return p


def digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 22), b""):
            h.update(block)
    return h.hexdigest()


def decoded_timeline(movie):
    """Presentation timestamps of the actual decoded frames in stored orientation."""
    import av
    with av.open(str(movie)) as container:
        if len(container.streams.video) != 1 or len(container.streams.audio) > 1:
            raise ValueError("Expected one video and at most one audio stream")
        stream = container.streams.video[0]
        stream.codec_context.thread_count = 1
        size = (stream.codec_context.width, stream.codec_context.height)
        times = []
        for frame in container.decode(stream):
            if frame.is_corrupt or frame.pts is None or (frame.width, frame.height) != size:
                raise ValueError("Corrupt, untimed or resized frame")
            times.append(int(frame.pts * frame.time_base * 10**9))
        if len(times) < 2 or np.any(np.diff(times) <= 0):
            raise ValueError("Missing or repeated video timestamps")
        return size, np.asarray(times), bool(container.streams.audio)


class Report:
    def __init__(self, session):
        self.session, self.rows = session, []

    def add(self, check, take, what, value, limit, ok):
        """ok is True (PASS), False (FAIL), None (OPEN: not done yet) or "NOTE" (reported only)."""
        status = "OPEN" if ok is None else "NOTE" if isinstance(ok, str) else "PASS" if ok else "FAIL"
        value = value if isinstance(value, str) else round(float(value), 3)
        action = "" if status in ("PASS", "NOTE") else TODO.get(check, "waits for the labels") if status == "OPEN" else FIX[check]
        self.rows.append(dict(session=self.session, check=check, take=take, what=what, value=value, limit=limit, status=status, action=action))

    def having(self, status):
        return sorted({r["check"] for r in self.rows if r["status"] == status})

    @property
    def failed(self):
        return self.having("FAIL")

    @property
    def open(self):
        return self.having("OPEN")


# ---------------------------------------------------------------- clocks
def tablet_taps(t, on, xy, target):
    """Contact starts within 8 mm of the printed tap target, midway between the last free and the first pressed sample."""
    up = np.flatnonzero(on[1:] & ~on[:-1]) + 1
    up = up[(np.linalg.norm(xy[up] - target, axis=1) < 8) & (t[up] - t[up - 1] < .012)]
    return .5 * (t[up] + t[up - 1])


def audio_events(x, fs):
    """Start of every loud click. Returns the times and the 1 to 10 kHz signal."""
    b = sosfiltfilt(butter(4, [1000, 10000], "band", fs=fs, output="sos"), x)
    w = int(fs * .001)
    env = np.sqrt(np.convolve(b ** 2, np.ones(w) / w, "same"))
    pk, _ = find_peaks(env, distance=int(.2 * fs))
    top = np.sort(env[pk])[::-1][:24]
    pk = pk[env[pk] > .2 * np.median(top)] if len(top) else pk
    out = []
    for p in pk:
        a = max(0, p - int(.1 * fs))
        floor = env[a:max(a + 1, p - int(.012 * fs))]
        limit = np.median(floor) + 5 * 1.4826 * np.median(np.abs(floor - np.median(floor))) + .03 * env[p]
        q = p
        while q > max(a, p - int(.012 * fs)) and env[q] > limit:
            q -= 1
        out.append((q + w / 2) / fs)
    return np.array(out), b


def video_events(t, marks):
    """The moment a falling mark stops: where the falling line (4 frames) meets the still level (4 frames), pooled over marks."""
    out = []
    for p in reversed(marks):
        ok = ~np.isnan(p[:, 0])
        if ok.sum() < 30:
            continue                                         # a pen without marks carries its top end in the last column only
        q = np.c_[np.interp(t, t[ok], p[ok, 0]), np.interp(t, t[ok], p[ok, 1])]
        v = np.linalg.norm(np.diff(q, axis=0), axis=1) / np.diff(t)
        k = np.arange(4, len(v) - 4)
        score = np.minimum.reduce([v[k - 1], v[k - 2], v[k - 3]]) - np.maximum.reduce([v[k + 1], v[k + 2], v[k + 3]])
        pk, h = find_peaks(score, distance=max(5, int(.2 / np.median(np.diff(t)))), height=1e-9)
        top = np.sort(h["peak_heights"])[::-1][:24]
        for i in k[pk[h["peak_heights"] > .3 * np.median(top)]] if len(top) else []:
            fall, still = slice(i - 3, i + 1), slice(i + 2, i + 6)
            d = q[i] - q[i - 3]
            s = q @ (d / np.linalg.norm(d))
            a, b = np.polyfit(t[fall], s[fall], 1)
            if ok[fall].sum() >= 3 and ok[still].sum() >= 3:  # one lost frame in a straight stretch is filled safely
                out.append((s[still].mean() - b) / a)
    if not out:
        return np.array([])
    out = np.sort(out)
    return np.array([np.median(g) for g in np.split(out, np.flatnonzero(np.diff(out) > .025) + 1)])       # one event per tap


def match(ref, ev, width):
    """Pair every reference tap with the nearest event, or drop it."""
    j = np.abs(ev[None] - ref[:, None]).argmin(1)
    return np.abs(ev[j] - ref) < width, ev[j]


def fit_clock(taps, events, latency=0.):
    """Fit on the first and last group of taps only. The middle group is test data."""
    ev = np.asarray(events) - latency
    groups = [g for g in np.split(np.arange(len(taps)), np.flatnonzero(np.diff(taps) > 2.5) + 1) if len(g) >= 4]
    if len(groups) != 3 or not len(ev):
        return None

    def vote(group, guess, width):
        """The offset that most pairs of tap and event agree on. The uneven gaps make it unique."""
        d = (ev[None] - taps[group][:, None]).ravel()
        d = d[np.abs(d - guess) < width]
        return d[np.array([(np.abs(d - x) < .008).sum() for x in d]).argmax()] if len(d) else np.nan

    first, middle, last = groups
    o1 = vote(first, 0, np.inf)                              # the clocks may start at any time
    o3 = vote(last, o1, .2)
    if np.isnan(o1) or np.isnan(o3):
        return None
    ok1, e1 = match(taps[first] + o1, ev, .02)
    ok3, e3 = match(taps[last] + o3, ev, .02)
    if ok1.sum() < 3 or ok3.sum() < 3:
        return None
    x, y = np.r_[taps[first][ok1], taps[last][ok3]], np.r_[e1[ok1], e3[ok3]]
    c, start = x.mean(), float(np.median(y - x))             # ms and ppm around a rough start, so that hours of offset hide no drift
    a, ppm = least_squares(lambda p: p[0] + p[1] * 1e-3 * (x - c) + (x + start - y) * 1e3, [0, 0], loss="soft_l1", f_scale=2.).x
    forward = lambda t: start + a * 1e-3 + ppm * 1e-6 * (t - c) + t
    back = lambda s: (s - start - a * 1e-3 + ppm * 1e-6 * c) / (1 + ppm * 1e-6)
    ok2, e2 = match(forward(taps[middle]), ev, .04)
    rest = np.abs(e2[ok2] - forward(taps[middle][ok2])) * 1e3
    return dict(to_tablet=back, ppm=ppm, found=[int(ok1.sum()), int(ok2.sum()), int(ok3.sum())], tapped=[len(g) for g in groups],
                median=float(np.median(rest)) if len(rest) else 99., p75=float(np.quantile(rest, .75)) if len(rest) else 99.)


# ---------------------------------------------------------------- geometry
def fit_affine(src, dst):
    A, *_ = np.linalg.lstsq(np.c_[src, np.ones(len(src))], dst, rcond=None)
    return lambda p: np.c_[p, np.ones(len(p))] @ A


class Camera:
    """Position from the printed crosses (12 fit, 8 test), lens from session.json."""

    def __init__(self, session, pts):
        i = session["camera"]["intrinsics"]
        self.K, self.D = np.array([[i["fx"], 0, i["cx"]], [0, i["fy"], i["cy"]], [0, 0, 1.]]), np.array(i["dist"], float)
        P, uv = np.c_[pts["paper_x_mm"], pts["paper_y_mm"], np.zeros(len(pts["u"]))], np.c_[pts["u"], pts["v"]]
        before, test = pts["when"] == "before", pts["role"] == "test"
        _, rv, tv = cv2.solvePnP(P[before & ~test], uv[before & ~test], self.K, self.D)
        self.R, self.t = cv2.Rodrigues(rv)[0], tv.ravel()
        self.C = -self.R.T @ self.t
        error = np.linalg.norm(self.on_paper(uv) - P[:, :2], axis=1)
        self.before, self.after = error[before & test], error[~before]

    def rays(self, uv):
        n = cv2.undistortPoints(np.asarray(uv, float).reshape(-1, 1, 2), self.K, self.D).reshape(-1, 2)
        d = np.c_[n, np.ones(len(n))] @ self.R
        return d / np.linalg.norm(d, axis=1, keepdims=True)

    def on_paper(self, uv, z=0.):
        d = self.rays(uv)
        return (self.C + ((z - self.C[2]) / d[:, 2])[:, None] * d)[:, :2]

    def scale(self):
        """Pixels per mm on a surface facing the camera, at the page centre."""
        return float(self.K[0, 0] / np.linalg.norm(self.C))

    def blocked(self, xy, edge):
        """True where the card blocks the straight line from the camera to a point on the page."""
        a, b = np.asarray(edge, float)
        n, w = np.array([b[1] - a[1], a[0] - b[0], 0.]), np.c_[xy, np.zeros(len(xy))] - self.C
        t = ((a - self.C) @ n) / (w @ n)
        Q = self.C + t[:, None] * w
        along = (Q - a)[:, :2] @ (b - a)[:2] / ((b - a)[:2] ** 2).sum()
        return (t > 0) & (t < 1) & (along > 0) & (along < 1) & (Q[:, 2] < a[2] + along * (b[2] - a[2]))

    def solve_pen(self, uv, marks):
        """Pen touching the paper: x, y, altitude, azimuth from the marks. Every start is tried and the best fit kept, so the mirror pose loses."""
        q = np.stack([(lambda c: c[:, :2] / c[:, 2:])(self.rays(uv[:, 2 * k:2 * k + 2]) @ self.R.T) for k in range(len(marks))], 1)
        best, cost, h = None, np.full(len(uv), np.inf), (1e-3, 1e-3, 1e-6, 1e-6)

        def pred(s):
            d = np.stack([np.cos(s[:, 2]) * np.cos(s[:, 3]), np.cos(s[:, 2]) * np.sin(s[:, 3]), np.sin(s[:, 2])], -1)
            c = (np.c_[s[:, :2], np.zeros(len(s))][:, None] + np.asarray(marks)[None, :, None] * d[:, None]) @ self.R.T + self.t
            return (c[..., :2] / c[..., 2:]).reshape(len(s), -1)

        for al in np.deg2rad([40, 65]):
            for az in np.deg2rad(np.arange(0, 360, 60)):
                foot = self.on_paper(uv[:, :2], marks[0] * np.sin(al)) - marks[0] * np.cos(al) * np.array([np.cos(az), np.sin(az)])
                s = np.c_[foot, np.full(len(uv), al), np.full(len(uv), az)]
                for _ in range(14):
                    J = np.stack([(pred(s + h[i] * np.eye(4)[i]) - pred(s - h[i] * np.eye(4)[i])) / (2 * h[i]) for i in range(4)], -1)
                    r = q.reshape(len(s), -1) - pred(s)
                    H = np.einsum("nki,nkj->nij", J, J) + 1e-12 * np.diag([1e-3, 1e-3, 1, 1])
                    s = s + np.clip(np.linalg.solve(H, np.einsum("nki,nk->ni", J, r)[..., None])[..., 0], [-20, -20, -.3, -.4], [20, 20, .3, .4])
                    s[:, 2] = np.clip(s[:, 2], .3, 1.55)
                e = ((q.reshape(len(s), -1) - pred(s)) ** 2).sum(1)
                best = s.copy() if best is None else np.where((e < cost)[:, None], s, best)
                cost = np.minimum(cost, e)
        return best


def shape_error(error, frame, group, smooth):
    """Shape error in mm, one number per string: shift the string to fit best, then root mean square distance.
    With smooth=True the path is first smoothed inside each stroke: median of 5 frames, then a quadratic over 7 frames."""
    out = []
    for g in np.unique(group[group >= 0]):
        e, f = error[group == g], frame[group == g]
        if smooth:
            parts = np.split(e, np.flatnonzero(np.diff(f) > 2) + 1)
            for k, p in enumerate(parts):
                if len(p) >= 9:
                    m = np.c_[medfilt(p[:, 0], 5), medfilt(p[:, 1], 5)]
                    m[[0, 1, -2, -1]] = np.median(p[:5], 0), np.median(p[:5], 0), np.median(p[-5:], 0), np.median(p[-5:], 0)
                    parts[k] = savgol_filter(m, 7, 2, axis=0)
            e = np.concatenate(parts)
        out.append(np.sqrt(((e - e.mean(0)) ** 2).sum(1).mean()))
    return np.array(out)


# ---------------------------------------------------------------- one take
class Take:
    def __init__(self, folder, session, report):
        self.p, self.s, self.name = folder, session, folder.name
        self.add = lambda check, what, value, limit, ok: report.add(check, self.name, what, value, limit, ok)
        self.take = json.loads((folder / "take.json").read_text())
        schema = json.loads((HERE / "take.schema.json").read_text())
        bad = [e.message for e in jsonschema.Draft202012Validator(schema).iter_errors(self.take)]
        self.add("V01", "take.json follows the schema", bad[0][:100] if bad else "valid", "valid", not bad)
        self.usable, self.real, c = not bad, session["stage"] != "rehearsal", self.take.get("condition", {})
        if bad:
            return
        self.hidden, self.marked, self.view = c["hiding"] != "none", c["marks_on_pen"], c["view"]
        self.frames, _ = table(folder / "frames.csv")
        self.tablet, _ = table(folder / "tablet.csv")
        try:
            self.touch = crosses(folder / "touch_points.csv")
        except ValueError as error:
            self.add("V20", "tablet calibration roster", str(error), "12 fit, 8 test, 4 repeats", False)
            self.usable = False
            return
        _, self.items = table(folder / "items.csv")
        self.marks_mm = np.array(session["pen"]["mark_from_tip_mm"], float)
        self.marks = [points(self.frames, f"m{k + 1}") for k in range(len(self.marks_mm))]
        self.target = np.array(self.take["tap_target_mm"], float)

    def run(self):
        if self.usable:
            for step in (self.plan, self.originals, self.timing, self.page, self.clocks, self.pen_in_frames, self.camera, self.labels, self.sound, self.strings):
                step()

    def plan(self):
        want, c, n = TAKES.get(self.name), self.take["condition"], Counter(r["kind"] for r in self.items)
        got = (c["hiding"], c["view"], c["marks_on_pen"])
        self.add("V04", "card, view and marks as planned for this take", " / ".join(map(str, got)), "section 5", want is not None and got == want[:3])
        if self.real:
            strings = (n["word"], n["shuffled"], n["digits"])
            self.add("V04", "words / shuffled / digit strings", " / ".join(map(str, strings)), " / ".join(map(str, want[3:])) if want else "-", want is not None and strings == want[3:])

    def originals(self):
        film, scan, cam = sorted(self.p.glob("video.*")), sorted(self.p.glob("scan.*")), self.s["camera"]
        if film or self.real:
            try:
                if len(film) != 1:
                    raise ValueError("Expected one original video")
                size, t, _ = decoded_timeline(film[0])
                rows = self.frames["pts_ns"]
                self.add("V03", "stored frame size of the film", "{} x {}".format(*size), "{width_px} x {height_px}".format(**cam), size == (cam["width_px"], cam["height_px"]))
                self.add("V03", "frames in the film / rows in frames.csv", f"{len(t)} / {len(rows)}", "equal", len(t) == len(rows))
                worst = np.abs(t - rows).max() / 1e6 if len(t) == len(rows) and len(t) else np.inf
                self.add("V03", "frame times against the film, largest difference (ms)", worst, "<= 0.02", worst <= .02)
            except Exception as e:                           # whatever is wrong with the file, the take cannot be used
                self.add("V03", "film can be read", str(e)[:60] or type(e).__name__, "readable", False)
        if scan:
            im = cv2.imread(str(scan[0]))
            self.add("V03", "scan: pixels on the long side (A5 at 300 dpi: 2480)", max(im.shape) if im is not None else "not readable", ">= 2400", im is not None and max(im.shape) >= 2400)
        elif self.real:
            self.add("V03", "scan of the written sheet", "not there yet", "300 dpi", None)

    def timing(self):
        dt, want = np.diff(self.frames["pts_ns"]) / 1e6, 1000 / self.s["camera"]["fps_nominal"]
        lost = float((dt > 1.5 * want).mean() * 100)
        self.add("V13", "frame interval, mean (ms)", dt.mean(), f"{want:.2f} +- 2 %", abs(dt.mean() / want - 1) < .02 and dt.min() > 0)
        self.add("V13", "gaps longer than 1.5 frames (%)", lost, "<= 0.1", lost <= .1)
        self.t, self.on = self.tablet["event_ns"] / 1e9, self.tablet["pressure"] > 0
        gaps = np.diff(self.tablet["event_ns"])
        contact = gaps[self.on[:-1] & self.on[1:]]
        elapsed = contact.sum()
        rate = 1e9 * len(contact) / elapsed if elapsed > 0 else 0.
        self.add("V14", "strictly increasing tablet timestamps", "yes" if (gaps > 0).all() else "no",
                 "yes", np.isfinite(gaps).all() and (gaps > 0).all())
        self.add("V14", "sustained tablet samples per second during contact", rate, ">= 190", rate >= 190)
        long = int((gaps[self.on[:-1]] > 20_000_000).sum())
        self.add("V14", "gaps over 20 ms while touching", long, "0", long == 0)

    def returns(self, check, points, residuals, limit):
        ids = points["point_id"][points["when"] == "after"]
        values = []
        for name in ("C00", "C04", "C15", "C19"):
            v = residuals[ids == name]
            if len(v) != 1 or not np.isfinite(v[0]):
                self.add(check, "repeat corner " + name, "missing or invalid", "one measurement", False)
                return
            values.append(v[0])
        detail = ", ".join(f"{v:.3f}" for v in values)
        self.add(check, "C00, C04, C15, C19 residuals (mm)", detail, f"each <= {limit}", max(values) <= limit)
        self.add(check, "maximum repeat corner residual (mm)", max(values), f"<= {limit}", max(values) <= limit)

    def page(self):
        """Tablet to paper. Every take has its own sheet, so every take has its own touched crosses."""
        P, Q = np.c_[self.touch["paper_x_mm"], self.touch["paper_y_mm"]], np.c_[self.touch["x_count"], self.touch["y_count"]]
        before, test = self.touch["when"] == "before", self.touch["role"] == "test"
        to_paper = fit_affine(Q[before & ~test], P[before & ~test])
        self.xy = to_paper(np.c_[self.tablet["x_count"], self.tablet["y_count"]])
        e = np.linalg.norm(to_paper(Q) - P, axis=1)
        a, b = e[before & test], e[~before]
        self.add("V20", "tablet to paper, unused crosses, median (mm)", np.median(a), "<= 0.5", np.median(a) <= .5)
        self.add("V20", "tablet to paper, unused crosses, 95% (mm)", np.quantile(a, .95), "<= 1.0", np.quantile(a, .95) <= 1.)
        self.returns("V20", self.touch, b, 1.0)
        self.add("V20", "crosses touched again after writing, median (mm)", np.median(b) if len(b) else "missing", "<= 0.5", len(b) > 0 and np.median(b) <= .5)

    def clocks(self):
        with wave.open(str(self.p / "audio.wav")) as h:
            self.fs, wide = h.getframerate(), h.getsampwidth()
            self.x = np.frombuffer(h.readframes(h.getnframes()), "<i2").reshape(-1, h.getnchannels()) / 32768. if wide == 2 else np.zeros((1, 1))
        self.add("V50", "sound: samples per second / bits", f"{self.fs} / {8 * wide}", "48000 / 16", (self.fs, wide) == (48000, 2))
        taps, self.clock = tablet_taps(self.t, self.on, self.xy, self.target), {}
        events, self.band = audio_events(self.x[:, 0], self.fs)
        film = video_events(self.frames["pts_ns"] / 1e9, self.marks)
        self.tracked = any((~np.isnan(m[:, 0])).sum() >= 30 for m in self.marks)
        for check, label, ev, late, limit in (("V10", "sound", events, self.s["audio"]["distance_mm"] / 343e3, (3, 6)), ("V11", "video", film, 0., (4, 8))):
            k = self.clock[label] = fit_clock(taps, ev, late)
            if label == "video" and not self.tracked:
                self.add(check, "video clock", "no marks yet", "3 groups of taps", None)
            elif k is None:
                self.add(check, f"{label} clock", "taps not found", "3 groups of taps", False)
            else:
                self.add(check, f"{label} clock, middle taps, median error (ms)", k["median"], f"<= {limit[0]}", k["median"] <= limit[0])
                self.add(check, f"{label} clock, middle taps, 75% within (ms)", k["p75"], f"<= {limit[1]}", k["p75"] <= limit[1])
                found = " ".join(f"{a}/{b}" for a, b in zip(k["found"], k["tapped"]))
                self.add(check, f"{label} taps found / tapped, per group", found, ">= 6 found", min(k["found"]) >= 6)
                self.add("V12", f"{label} clock rate against tablet (ppm)", k["ppm"], "within 600", abs(k["ppm"]) <= 600)

    def pen_in_frames(self):
        """For every film frame: is the pen writing, where is the true tip, and which string is it?"""
        n = len(self.frames["pts_ns"])
        self.writing, self.true, self.string = np.zeros(n, bool), np.full((n, 2), np.nan), np.full(n, -1)
        if not self.clock["video"]:
            return
        t, ft = self.t, self.clock["video"]["to_tablet"](self.frames["pts_ns"] / 1e9)
        j = np.clip(np.searchsorted(t, ft), 1, len(t) - 1)
        w = np.clip((ft - t[j - 1]) / (t[j] - t[j - 1]), 0, 1)[:, None]
        self.true = self.xy[j - 1] * (1 - w) + self.xy[j] * w
        self.writing = self.on[j] & self.on[j - 1] & (t[j] - t[j - 1] < .012) & (np.linalg.norm(self.true - self.target, axis=1) > 12)
        for i, r in enumerate(self.items):
            self.string[self.writing & (ft > float(r["start_ns"]) / 1e9) & (ft < float(r["end_ns"]) / 1e9)] = i

    def camera(self):
        path = self.p / "camera_points.csv"
        if not path.exists():
            for check in ("V21", "V23", "V30" if not self.hidden else "V43", "V31"):
                self.add(check, "needs camera_points.csv", "not there yet", "-", None)
            return
        try:
            camera_points = crosses(path, camera=True)
        except ValueError as error:
            self.add("V21", "camera calibration roster", str(error), "12 fit, 8 test, 20 repeats", False)
            return
        cam = Camera(self.s, camera_points)
        a, b = cam.before, cam.after
        self.add("V21", "camera to paper, unused crosses, median (mm)", np.median(a), "<= 0.3", np.median(a) <= .3)
        self.add("V21", "camera to paper, unused crosses, 95% (mm)", np.quantile(a, .95), "<= 0.6", np.quantile(a, .95) <= .6)
        self.returns("V21", camera_points, b, .6)
        self.add("V21", "same crosses after the take, median (mm)", np.median(b) if len(b) else "missing", "<= 0.3", len(b) > 0 and np.median(b) <= .3)
        self.add("V23", "scale facing the camera, at the page centre (px per mm)", cam.scale(), ">= 5", cam.scale() >= 5)
        if not self.clock["video"]:
            return
        use = np.flatnonzero(self.writing & ~np.isnan(np.hstack(self.marks)).any(1))
        if self.marked and len(use):
            pose = cam.solve_pen(np.hstack(self.marks)[use], self.marks_mm)
            error = pose[:, :2] - self.true[use]
            shift, steep = float(np.linalg.norm(np.median(error, 0))), float(np.degrees(np.median(pose[:, 2])))
            shape = float(np.median(shape_error(error, use, self.string[use], smooth=True)))
            decides = self.s["stage"] in ("rehearsal", "self") and steep <= STEEP                    # see NOTE above and DATA_SPEC.md, section 8
            self.add("V31", "tip from the marks against tablet, constant shift (mm)", shift, "<= 1.0", shift <= 1.)
            self.add("V31", "tip from the marks, shape error, median string (mm)", shape, f"<= {SHAPE_LIMIT}" if decides else "reported only", shape <= SHAPE_LIMIT if decides else "NOTE")
            self.add("V31", "pen height angle, median (degrees)", steep, "reported only", "NOTE")
            look, lean = cam.C[:2] - pose[:, :2].mean(0), np.stack([np.cos(pose[:, 3]), np.sin(pose[:, 3])], -1)
            ang = float(np.degrees(np.arccos(np.clip(np.median(lean @ (look / np.linalg.norm(look))), -1, 1))))
            self.add("V24", "angle between pen lean and camera (90 = side-on)", ang, "view A: outside 60 to 120", self.view != "A" or not 60 < ang < 120)
        if self.hidden:
            share = float(cam.blocked(self.true[self.writing], self.take["barrier_edge_mm"]).mean())
            self.add("V43", "writing frames where the card blocks the line to the tip", share, "1.0", share == 1.)
        else:
            tip = points(self.frames, "tip")
            m = np.flatnonzero((self.string >= 0) & ~np.isnan(tip).any(1))
            fewest = min(np.bincount(self.string[m], minlength=len(self.items))) if len(m) else 0
            enough = len(m) >= TIP_LABELS and fewest >= TIP_PER_STRING
            self.add("V30", "frames with a tip label / fewest in one string", f"{len(m)} / {fewest}", f">= {TIP_LABELS} / {TIP_PER_STRING}", True if enough else None)
            if enough:
                error = cam.on_paper(tip[m]) - self.true[m]
                level, shape = np.linalg.norm(error, axis=1), shape_error(error, m, self.string[m], smooth=False)
                self.add("V30", "filmed tip against tablet tip, median (mm)", np.median(level), "<= 0.5", np.median(level) <= .5)
                self.add("V30", "filmed tip against tablet tip, 95% (mm)", np.quantile(level, .95), "<= 1.0", np.quantile(level, .95) <= 1.)
                self.add("V30", "filmed tip, shape error, median string (mm)", np.median(shape), f"<= {SHAPE_LIMIT}", np.median(shape) <= SHAPE_LIMIT)

    def labels(self):
        used = self.marks if self.marked else self.marks[-1:]                                     # without marks only the pen's top end is labelled
        if self.tracked and self.writing.any():
            share = float((~np.isnan(np.hstack(used)).any(1))[self.writing].mean())
            self.add("V40", "writing frames with " + ("all marks" if self.marked else "the pen's top end") + " visible", share, ">= 0.8", share >= .8)
        else:
            self.add("V40", "writing frames with all marks visible", "no marks yet", ">= 0.8", None)
        names, odd, blank = [f"m{k + 1}" for k in range(len(self.marks))] + ["tip"], 0, True
        for n in names:
            u, v, vis = (self.frames[f"{n}_{c}"] for c in ("u", "v", "vis"))
            odd += int((~np.isin(vis, (0, 2)) | (np.isnan(u) != np.isnan(v)) | (np.isnan(u) != (vis != 2))).sum())
            blank &= bool(np.isnan(np.r_[u, v, vis]).all())
        self.add("V44", "labels where visibility and coordinates disagree", "no labels yet" if blank else odd, "0", None if blank else odd == 0)
        if self.hidden:
            n = int((~np.isnan(self.frames["tip_u"]) | (self.frames["tip_vis"] > 0)).sum())
            self.add("V41", "tip labels in a hidden take", n, "0", n == 0)
            self.leaks()
        names = names[:-1] if self.marked else names[-2:-1]
        names = names + ([] if self.hidden else ["tip"])
        checked = np.flatnonzero(self.frames["checked"] == 1)
        n = int(self.writing[checked].sum())
        self.add("V45", "writing frames checked by a person", n, f">= {CHECKED_FRAMES}", True if n >= CHECKED_FRAMES else None)
        path = self.p / "marks_second.csv"
        second = table(path)[0] if path.exists() else dict(frame=np.array([]))
        ok, detail = review_evidence.repeat_status(self.frames, second, self.writing, names, SECOND_SHARE)
        self.add("V45", "comparable repeat marks", detail, f">= {SECOND_SHARE:.0%}, median <= 2 px", ok)

    def leaks(self):
        ok, detail = review_evidence.leak_status(self.p, self.items, CLIPS_VIEWED)
        self.add("V42", "two independent reviews, no tip or ink", detail, f">= {CLIPS_VIEWED} each", ok)

    def sound(self):
        clip = float((np.abs(self.x) >= .999).mean(0).max() * 100)
        self.add("V50", "clipped sound samples, worst channel (%)", clip, "<= 0.01", clip <= .01)
        if self.clock["sound"]:
            tt = self.clock["sound"]["to_tablet"](np.arange(0, len(self.x), 48) / self.fs)
            k = np.clip(np.searchsorted(self.t, tt), 0, len(self.t) - 1)
            e, far = self.band[::48] ** 2, np.linalg.norm(self.xy[k] - self.target, axis=1) > 12
            a, b = np.array(self.take["quiet_ns"]) / 1e9
            write, quiet = e[self.on[k] & far & (np.abs(self.t[k] - tt) < .01)], e[(tt > a) & (tt < b)]
            db = 10 * np.log10(write.mean() / max(quiet.mean(), 1e-14)) if len(write) and len(quiet) else -99.
            self.add("V51", "writing louder than silence, 1 to 10 kHz (dB)", db, ">= 6", db >= 6)

    def strings(self):
        pair, issue, wrote = {}, [], []
        for r in self.items:
            try:
                flags = review_evidence.item_flags(r.get("flags"))
            except ValueError as error:
                issue.append(f"{r['item_id']}: {error}")
                continue
            if "skipped" not in flags:
                wrote.append(r)
            if not r["item_id"].strip():
                issue.append("blank item ID")
            if r["kind"] not in ("word", "shuffled", "digits"):
                issue.append(f"{r['item_id']}: unknown kind")
            if len(r["prompt_text"]) != 6:
                issue.append(f"{r['item_id']}: not six characters")
            if r["kind"] == "digits":
                if r["pair_id"] or not r["prompt_text"].isdigit():
                    issue.append(f"{r['item_id']}: invalid digit item")
            elif not r["pair_id"].strip() or r["kind"] in pair.get(r["pair_id"], {}):
                issue.append(f"{r['item_id']}: missing or duplicate pair member")
            else:
                pair.setdefault(r["pair_id"], {})[r["kind"]] = r["prompt_text"]
        for k, v in pair.items():
            if set(v) != {"word", "shuffled"} or Counter(v["word"]) != Counter(v["shuffled"]):
                issue.append(f"{k}: not the same letters")
            elif sum(a != b for a, b in zip(v["word"], v["shuffled"])) < 4:
                issue.append(f"{k}: fewer than 4 places changed")
        issue += [f"{k}: used twice" for k, n in Counter(r["item_id"] for r in self.items).items() if n > 1]
        self.add("V60", "strings and matched pairs", issue[0] if issue else "consistent", "consistent", not issue)
        text = sum(bool(r["written_text"].strip()) for r in wrote)
        self.add("V60", "strings with their written text filled in", f"{text} of {len(wrote)}", "all", True if text == len(wrote) else False if text else None)
        span = sorted((float(r["start_ns"]) / 1e9, float(r["end_ns"]) / 1e9) for r in wrote)
        wrong = sum(not self.on[(self.t > a) & (self.t < b)].any() for a, b in span) + sum(b[0] < a[1] for a, b in zip(span, span[1:]))
        self.add("V61", "strings without ink, or overlapping", wrong, "0", wrong == 0)


# ---------------------------------------------------------------- one session
def check_sums(folder, report):
    def compare(name, files, missing_is):
        path = folder / name
        if not path.exists():
            report.add("V02", "-", f"files match {name}", "list missing", "all match", missing_is)
            return
        listed = {p.strip(): h for h, p in (line.split(maxsplit=1) for line in path.read_text().splitlines() if line.strip())}
        wrong = [n for n, p in files.items() if listed.get(n) != known.setdefault(n, digest(p))] + [n for n in listed if n not in files]
        report.add("V02", "-", f"files match {name}", ", ".join(wrong[:2]) or "all match", "all match", not wrong and bool(listed))

    known, skip = {}, ("RAW_SHA256SUMS", "SHA256SUMS", "qa.json")
    every = {str(p.relative_to(folder)): p for p in sorted(folder.rglob("*")) if p.is_file() and p.name not in skip}
    compare("RAW_SHA256SUMS", {n: p for n, p in every.items() if any(p.match(r) for r in RAW_FILES)}, False)
    compare("SHA256SUMS", every, None)


def acquisition_issues(folder, session):
    name = session["tablet"]["acceptance_report"]
    if Path(name).name != name or not name.endswith(".md"):
        return ["Missing local day-one report"]
    issues = day_one.check_report(folder / name, session)
    try:
        profile = json.loads((folder / "lens_profile.json").read_text())
        cam = session["camera"]
        frames = profile["frames"]
        if (not isinstance(frames, list) or len(frames) != 25 or
                any(type(i) is not int or i < 0 for i in frames) or frames != sorted(set(frames)) or
                len(bytes.fromhex(profile["video_sha256"])) != 32 or
                not cam["lens_id"].strip() or
                any(profile[k] != cam[k] for k in ("width_px", "height_px", "phone_model",
                                                   "lens_id", "fps_nominal", "intrinsics"))):
            issues.append("Mismatched lens calibration")
    except (KeyError, TypeError, ValueError, OSError):
        issues.append("Missing or invalid lens calibration")
    return issues


def check_session(folder):
    folder = Path(folder)
    rep, schema = Report(folder.name), json.loads((HERE / "session.schema.json").read_text())
    try:
        s = json.loads((folder / "session.json").read_text())
        errors = [f"{'/'.join(map(str, e.path)) or 'top'}: {e.message}" for e in jsonschema.Draft202012Validator(schema).iter_errors(s)]
    except (OSError, ValueError) as e:
        errors, s = [str(e)], None
    rep.add("V01", "-", "session.json follows the schema", errors[0][:100] if errors else "valid", "valid", not errors)
    check_sums(folder, rep)
    if errors:
        return rep, None                                     # nothing below can be trusted without this file
    real, takes = s["stage"] != "rehearsal", sorted(p for p in folder.iterdir() if p.is_dir() and p.name.startswith("T"))
    spread = float(np.ptp(np.array(s["pen"]["mark_repeats_mm"], float), axis=0).max())
    rep.add("V22", "-", "mark distances, range over repeats (mm)", spread, "<= 0.1", spread <= .1)
    if real:
        issues = acquisition_issues(folder, s)
        rep.add("V05", "-", "equipment report and lens profile", ", ".join(issues) or "complete",
                "D1-D9 and matching calibration", not issues)
    lack = [n for n in NEEDED[s["stage"]] if n not in {p.name for p in takes}]
    rep.add("V04", "-", "takes needed for this stage", ", ".join(lack) + " missing" if lack else "complete", "complete", not lack)
    for p in takes:
        miss = [f for f in DAY_FILES if not (p / f).exists() or not (p / f).stat().st_size]
        rep.add("V03", p.name, "files of the recording day", ", ".join(miss) or "complete", "complete", not miss)
        if not miss:
            Take(p, s, rep).run()
    return rep, s["writer"]["id"]


def main(argv=None):
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("sessions", nargs="+")
    a.add_argument("--splits", help='for example {"pilot": ["W001"], "main": ["W009"]}')
    a.add_argument("--json", help="write all rows to this file")
    a.add_argument("--quiet", action="store_true")
    v, rows, failed, still_open = a.parse_args(argv), [], [], []
    for f in v.sessions:
        rep, writer = check_session(f)
        if v.splits:
            split = json.loads(Path(v.splits).read_text())
            stage = json.loads((Path(f)/"session.json").read_text())["stage"] if writer else None
            w = [k for k, members in split.items() if isinstance(members, list) for x in members if x == writer]
            rep.add("V70", "-", "writer appears once in the declared split", ", ".join(w) or "none", str(stage), w == [stage])
        rows, failed, still_open = rows + rep.rows, failed + rep.failed, still_open + rep.open
        if not v.quiet:
            print(f"\n{f}")
            for r in rep.rows:
                print(f"  {r['status']:4s} {r['check']} {r['take']:3s} {r['what']:62s} {str(r['value']):>22s}   {r['limit']}")
                if r["action"]:
                    print(f"         -> {r['action']}")
            print(f"  failed: {', '.join(rep.failed) or 'none'}    still open: {', '.join(rep.open) or 'none'}")
    if v.json:
        Path(v.json).write_text(json.dumps(rows, indent=1))
    return 1 if failed else 2 if still_open else 0


if __name__ == "__main__":
    sys.exit(main())

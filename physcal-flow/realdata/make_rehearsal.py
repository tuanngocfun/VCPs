"""Write one SIMULATED example session in exactly the format a real recording must use (DATA_SPEC.md, section 7).

Letter shapes come from real people (UJI Pen Characters v2, CC BY 4.0), pen tilt from real writing (DiaGraMo, CC BY 4.0).
The camera, the clocks, the tablet and the sound are SIMULATED. An example session proves that the tools run and that the
checks catch mistakes. It never enters a score and never supports a claim about real recordings.

  python make_rehearsal.py --out DIR [--full] [--video] [--fault NAME] [--writer 41] [--seed 0]

  --full    all five takes with all 84 strings. Without it: a short session with T00, T01 and T03
  --video   also draw a simple film and a scan of every take, to try the tools that read phone files. Slow: several minutes
"""
import argparse
import csv
import glob
import hashlib
import json
import re
import wave
import zipfile
from concurrent.futures import ProcessPoolExecutor
from fractions import Fraction
from pathlib import Path

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.signal import butter, sosfilt

UJI = "/data/ngocnt/physcal-review/data/ujiv2.zip"
DIAGRAMO = "/data/ngocnt/physcal-review/data/diagramo_copy4/*.svc"

MARKS = np.array([75., 102., 128.])                          # mm from the tip, mark 1 is the lowest
END = 132.6                                                  # mm from the tip to the top end, the only point used when the pen has no marks
W, H, FPS = 1080, 1920, 120                                  # stored frame. View B turns the phone, not the stored frame
K = np.array([[2600., 0, W / 2], [0, 2600., H / 2], [0, 0, 1]])   # 2x phone lens at 500 mm: 5.2 px per mm facing the camera
DIST = np.array([-.03, .01, 0, 0, 0.])
VIEWS = {"A": dict(elev=35, azim=225, aim=(0, 0, 130.), turn=0, card=100.), "B": dict(elev=25, azim=180, aim=(0, 0, 60.), turn=90, card=65.)}
CARD = dict(away=90., half=90.)                              # card between camera and page, mm from the page centre
TARGET = np.array([-55., 0.])                                # printed tap target
LINES = [(x, 34. - 8 * i) for x in (-41., 3.) for i in range(10)]                                    # left end of the 20 printed lines
CROSSES = np.array([[x, y] for y in (-38, -13, 13, 38) for x in (-44, -22, 0, 22, 44)], float)
TEST_CROSSES = [1, 3, 6, 8, 11, 13, 16, 18]
REACH = 5.                                                   # mm. The tablet loses this kind of ink pen above about 5 mm
EPOCH = 51234.5                                              # the tablet computer has been running for hours; the phone starts at zero
TICKS = 90000                                                # time steps per second in the film file
AUDIO_START, AUDIO_PPM, VIDEO_START, VIDEO_PPM = 1.37, 45e-6, .82, -110e-6                            # what the clock check must find
WORDS = ("planet bridge candle forest silver monkey guitar window garden market finger basket pencil rocket orange dinner winter spring "
         "street travel turtle ticket pocket island mirror hammer jacket castle dragon flower animal number doctor engine family hunter").split()
PLAN = {"T00": ("A", True, 2, 0), "T01": ("A", True, 8, 4), "T02": ("A", True, 8, 4), "T03": ("A", False, 10, 0), "T04": ("B", True, 10, 0)}  # view, marks, pairs, digit strings
SHORT = {"T00": ("A", True, 2, 0), "T01": ("A", True, 3, 1), "T03": ("A", False, 2, 0)}

FAULTS = {  # planted mistake -> the check that must notice it, and how
    "audio_clock_bends_12ms": ("V10", "FAIL"), "video_clock_bends_15ms": ("V11", "FAIL"), "frames_dropped": ("V13", "FAIL"),
    "tablet_gaps_40ms": ("V14", "FAIL"), "tablet_slipped_1.5mm": ("V20", "FAIL"), "camera_nudged_0.3deg": ("V21", "FAIL"),
    "mark_repeat_spread_0.4mm": ("V22", "FAIL"), "side_on_camera": ("V24", "FAIL"), "only_60_tip_labels": ("V30", "OPEN"),
    "mark_typo_2mm": ("V31", "FAIL"), "mark_1_wanders_4px": ("V31", "FAIL"), "tip_label_in_hidden_take": ("V41", "FAIL"),
    "reviewers_saw_ink": ("V42", "FAIL"), "card_too_low": ("V43", "FAIL"), "lost_marks_keep_coordinates": ("V44", "FAIL"),
    "second_person_missing": ("V45", "OPEN"), "second_person_disagrees_4px": ("V45", "FAIL"), "right_channel_clipped": ("V50", "FAIL"),
    "room_too_noisy": ("V51", "FAIL"), "shuffle_changes_a_letter": ("V60", "FAIL"), "shuffle_moves_two_letters": ("V60", "FAIL"),
    "written_text_missing": ("V60", "FAIL"), "wrong_view_noted": ("V04", "FAIL"), "pen_length_zero": ("V01", "FAIL"),
    "file_changed_after_checksum": ("V02", "FAIL")}
EVERY_TAKE = ("camera_nudged_0.3deg", "tablet_slipped_1.5mm", "only_60_tip_labels")                    # the others hit hidden takes only


# ---------------------------------------------------------------- real strokes and pen angles
def letters(writer):
    text, bank, i = zipfile.ZipFile(UJI).read("ujipenchars2.txt").decode("utf-8").splitlines(), {}, 0
    while i < len(text):
        m = re.match(r"\s*WORD (\S+) (?:trn|tst)_(UJI|UPV)_W(\d+)-(\d+)", text[i])
        i += 1
        if m:
            n, unit = int(text[i].split()[1]), 100. if m[2] == "UJI" else 152.                       # units per mm
            strokes = [np.array(list(map(int, line.split("#")[1].split())), float).reshape(-1, 2) / unit * [1, -1] for line in text[i + 1:i + 1 + n]]
            i += 1 + n
            if int(m[3]) == writer:
                bank.setdefault(m[1], []).append(strokes)
    return bank


def pose_series(rng):
    files = sorted(glob.glob(DIAGRAMO))
    a = np.array(Path(files[rng.integers(len(files))]).read_text().split("\n", 1)[1].split(), float).reshape(-1, 7)
    a = a[np.r_[True, np.diff(a[:, 2]) > 0]]
    a = a[(a[:, 3] > 0) & (a[:, 5] < 89)]
    g, t = np.arange(0, min(len(a) * .005, 60), .005), np.arange(len(a)) * .005
    al = gaussian_filter1d(np.interp(g, t, np.deg2rad(a[:, 5])), 20)
    az = gaussian_filter1d(np.interp(g, t, np.unwrap(np.deg2rad(a[:, 4]))), 20)
    return al, az - az.mean() + np.deg2rad(-45 + rng.normal(0, 6))                                   # right-hander: top end toward the writer's right


# ---------------------------------------------------------------- the pen
class Pen:
    """Builds the true tip path at 1 kHz: x, y, height, contact."""

    def __init__(self, start):
        self.p, self.c = [np.array([[*start, 12.]])], [np.zeros(1, bool)]

    @property
    def now(self):
        return sum(len(x) for x in self.p) / 1000

    def add(self, xyz, contact):
        self.p.append(xyz)
        self.c.append(np.full(len(xyz), contact))

    def wait(self, s):
        self.add(np.repeat(self.p[-1][-1:], max(1, int(s * 1000)), 0), bool(self.c[-1][-1]))

    def fly(self, to, seconds, peak, end=0.):
        a, u = self.p[-1][-1], np.linspace(0, 1, max(20, int(seconds * 1000)) + 1)[1:, None]
        s = u * u * (3 - 2 * u)
        self.add(np.c_[a[None, :2] * (1 - s) + np.asarray(to)[None] * s, a[2] * (1 - s) + peak * np.sin(np.pi * u) + end * u], False)

    def tap_group(self, rng):
        """Eight taps. The pen falls straight and stops suddenly, which makes a tap visible in picture, sound and tablet."""
        self.fly(TARGET, .5, 6, end=12.)
        for gap in rng.permutation([.42, .55, .63, .74, .86, .97, 1.08, 1.2]):
            n = int(12. / rng.uniform(160, 260) * 1000)
            xy = self.p[-1][-1:, :2]
            self.add(np.c_[np.repeat(xy, n, 0), np.linspace(12., 0, n + 1)[1:]], False)
            self.add(np.c_[np.repeat(xy, 90, 0), np.zeros(90)], True)
            u = np.linspace(0, 1, max(60, int(gap * 1000) - 160))
            self.add(np.c_[np.repeat(xy, len(u), 0), 12 * np.clip(u * 3, 0, 1)], False)

    def stroke(self, s, v0):
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(s, axis=0), axis=1))]
        if d[-1] < .05:
            self.add(np.c_[np.repeat(s[:1], 60, 0), np.zeros(60)], True)
            return
        g = np.arange(0, d[-1], .02)
        q = np.c_[np.interp(g, d, s[:, 0]), np.interp(g, d, s[:, 1])]
        q = gaussian_filter1d(q, 8, axis=0, mode="nearest") if len(q) > 20 else q
        t1 = np.gradient(q, axis=0) / .02
        t2 = np.gradient(t1, axis=0) / .02
        curve = np.abs(t1[:, 0] * t2[:, 1] - t1[:, 1] * t2[:, 0]) / np.maximum((t1 ** 2).sum(1), 1e-6) ** 1.5
        time = np.cumsum(.02 / (v0 * np.clip((.4 / np.maximum(curve, 1e-3)) ** (1 / 3), .35, 1.8)))                       # slower in tight curves
        k = np.arange(0, time[-1], .001)
        self.add(np.c_[np.interp(k, time, q[:, 0]), np.interp(k, time, q[:, 1]), np.zeros(len(k))], True)


def write_strings(strings, bank, rng):
    """One take: taps, first half, taps, second half, taps. Returns path, contact and the strings with their times."""
    pen, v0, items = Pen(TARGET), rng.uniform(35, 60), []
    pen.wait(3.)
    pen.tap_group(rng)
    for i, s in enumerate(strings):
        if i == len(strings) // 2:
            pen.tap_group(rng)
        chosen = [bank[ch][rng.integers(len(bank[ch]))] for ch in s["prompt_text"]]
        gaps = rng.uniform(1.2, 2.2, 6)
        wide = sum(np.ptp(np.concatenate(c)[:, 0]) for c in chosen) + gaps[:5].sum()
        fit, (x, y), begin = min(1., 39. / wide), LINES[i], None                                   # people fit their writing to the line
        for ch, strokes, gap in zip(s["prompt_text"], chosen, gaps):
            q = np.concatenate(strokes) * fit
            low = {"g": .45, "j": .35, "p": .45, "q": .45, "y": .45}.get(ch, 0.) * np.ptp(q[:, 1])      # part of the letter below the line
            for k in strokes:
                k = k * fit + [x - q[:, 0].min(), y - q[:, 1].min() - low]
                far = np.linalg.norm(k[0] - pen.p[-1][-1, :2])
                pen.fly(k[0], np.clip(rng.lognormal(np.log(.30), .35), .12, .8) + far / 250, rng.uniform(1.5, 4.5))
                begin = begin or pen.now
                pen.stroke(k, v0)
            x += np.ptp(q[:, 0]) + gap * fit
        items.append(dict(s, start=begin - .05, end=pen.now + .05))
        pen.fly([x + 4, y + 6], .4, 6)
        pen.wait(1.2)
    pen.tap_group(rng)
    pen.fly([50, -30], .6, 10, end=12.)
    pen.wait(2.5)
    P, C = np.concatenate(pen.p), np.concatenate(pen.c)
    P[:, 2] = np.maximum(P[:, 2], 0)
    return P, C, items


# ---------------------------------------------------------------- camera and card
def look_at(elev, azim, aim, turn=0, dist=500.):
    """Aimed above the page, so the page sits low in the frame and every mark stays inside it. turn = phone held sideways."""
    e, a, r = np.deg2rad(elev), np.deg2rad(azim), np.deg2rad(turn)
    C = dist * np.array([np.cos(e) * np.sin(a), -np.cos(e) * np.cos(a), np.sin(e)])
    f = np.array(aim) - C
    f /= np.linalg.norm(f)
    right = np.cross(f, [0, 0, 1.])
    right /= np.linalg.norm(right)
    R = np.array([[np.cos(r), -np.sin(r), 0], [np.sin(r), np.cos(r), 0], [0, 0, 1.]]) @ np.stack([right, np.cross(f, right), f])      # OpenCV: x right, y down, z forward
    return R, -R @ C


def project(P, R, t):
    return cv2.projectPoints(np.asarray(P, float).reshape(-1, 1, 3), cv2.Rodrigues(R)[0], t, K, DIST)[0].reshape(-1, 2)


def card(azim, high):
    """Both ends of the top edge of a card that stands across the camera's line of view."""
    a = np.deg2rad(azim)
    u, v = np.array([np.sin(a), -np.cos(a)]), np.array([np.cos(a), np.sin(a)])
    return np.array([[*(CARD["away"] * u - CARD["half"] * v), high], [*(CARD["away"] * u + CARD["half"] * v), high]])


def behind(points, C, edge):
    """True where the card blocks the line from camera C to the point."""
    n, w = np.array([edge[1, 1] - edge[0, 1], edge[0, 0] - edge[1, 0], 0.]), points - C
    t = ((edge[0] - C) @ n) / (w @ n)
    Q = C + t[:, None] * w
    along = (Q - edge[0]) @ (edge[1] - edge[0]) / ((edge[1] - edge[0]) ** 2).sum()
    return (t > 0) & (t < 1) & (along > 0) & (along < 1) & (Q[:, 2] < edge[0, 2])


# ---------------------------------------------------------------- files
def rows(path, header, data):
    with open(path, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(data)


def sums(folder):
    """RAW_SHA256SUMS: what the recording day produced. SHA256SUMS: everything, written again after labelling."""
    every = [p for p in sorted(folder.rglob("*")) if p.is_file() and p.name not in ("RAW_SHA256SUMS", "SHA256SUMS", "qa.json")]
    line = {p: f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(folder)}\n" for p in every}
    raw = ("video.*", "audio.wav", "tablet.csv", "touch_points.csv")
    (folder / "RAW_SHA256SUMS").write_text("".join(line[p] for p in every if any(p.match(r) for r in raw)))
    (folder / "SHA256SUMS").write_text("".join(line.values()))


def film(path, ticks, tip, axis, R, t, edge, marked, sound):
    """A cartoon of the scene: page, pen with its marks, card in front. Enough to try a tracker, not to judge one."""
    import av
    flat = lambda q: np.round(q * 16).astype(np.int32)                                             # 1/16 pixel
    page = project([[-105, -74, 0], [105, -74, 0], [105, 74, 0], [-105, 74, 0]], R, t)
    back = np.full((H * 3 // 2, W), 128, np.uint8)
    back[:H] = 120
    cv2.fillConvexPoly(back[:H], flat(page), 225, cv2.LINE_AA, 4)
    wall = project([edge[0], edge[1], [*edge[1][:2], 0], [*edge[0][:2], 0]], R, t) if edge is not None else None
    ends = {m: project(tip + m * axis, R, t) for m in (0., END, *(np.r_[MARKS - 1.5, MARKS + 1.5] if marked else []))}
    side = 4.5 * K[0, 0] / 500                                                                    # half the pen's width in pixels
    with av.open(str(path), "w") as f:
        v = f.add_stream("libx264", rate=FPS, options=dict(preset="ultrafast", crf="20"), width=W, height=H, pix_fmt="yuv420p")
        v.codec_context.time_base = Fraction(1, TICKS)
        a = f.add_stream("pcm_s16le", rate=48000, layout="stereo")
        for i, k in enumerate(ticks):
            im = back.copy()
            d = ends[END][i] - ends[0.][i]
            n = side * np.array([-d[1], d[0]]) / np.linalg.norm(d)
            quad = lambda p, q: flat(np.array([p - n, p + n, q + n, q - n]))
            cv2.fillConvexPoly(im[:H], quad(ends[0.][i], ends[END][i]), 185, cv2.LINE_AA, 4)
            for m in MARKS if marked else ():
                cv2.fillConvexPoly(im[:H], quad(ends[m - 1.5][i], ends[m + 1.5][i]), 25, cv2.LINE_AA, 4)
            if wall is not None:
                cv2.fillConvexPoly(im[:H], flat(wall), 70, cv2.LINE_AA, 4)
            pic = av.VideoFrame.from_ndarray(im, format="yuv420p")
            pic.pts, pic.time_base = int(k), Fraction(1, TICKS)
            f.mux(v.encode(pic))
        f.mux(v.encode())
        for i in range(0, len(sound), 4800):
            block = av.AudioFrame.from_ndarray(sound[i:i + 4800].reshape(1, -1), format="s16", layout="stereo")
            block.sample_rate, block.pts, block.time_base = 48000, i, Fraction(1, 48000)
            f.mux(a.encode(block))
        f.mux(a.encode())


def scan(path, P, C):
    """The written sheet at 300 dpi, A5 lying sideways."""
    s, im = 300 / 25.4, np.full((1748, 2480, 3), 255, np.uint8)
    at = lambda q: np.round((np.asarray(q, float) * [1, -1] + [105, 74]) * s).astype(np.int32)
    for x, y in LINES:
        cv2.line(im, at([x, y]).tolist(), at([x + 39, y]).tolist(), (216, 209, 201), 3, cv2.LINE_AA)
    for x, y in CROSSES:
        cv2.line(im, at([x - 2, y]).tolist(), at([x + 2, y]).tolist(), (208, 111, 29), 5, cv2.LINE_AA)
        cv2.line(im, at([x, y - 2]).tolist(), at([x, y + 2]).tolist(), (208, 111, 29), 5, cv2.LINE_AA)
    cv2.circle(im, at(TARGET).tolist(), round(3 * s), (58, 72, 192), 5, cv2.LINE_AA)
    for g in np.split(np.arange(len(P)), np.flatnonzero(np.diff(C.astype(int))) + 1):
        if C[g[0]]:
            cv2.polylines(im, [at(P[g, :2]).reshape(-1, 1, 2)], False, (40, 30, 30), 5, cv2.LINE_AA)
    cv2.imwrite(str(path), im)


# ---------------------------------------------------------------- one take
def make_take(folder, take, view, marked, strings, bank, seed, fault, video):
    folder.mkdir(parents=True)
    rng, hidden = np.random.default_rng(seed), take != "T00"
    bad = lambda n: fault == n and (hidden or n in EVERY_TAKE)
    al, az = pose_series(rng)
    P, C, items = write_strings(strings, bank, rng)
    T = np.arange(len(P)) / 1000
    phase = np.abs((np.arange(len(T)) / 5 + rng.uniform(0, len(al))) % (2 * len(al) - 2) - (len(al) - 1))                 # play the angles forward and back
    A, Z = (np.interp(phase, np.arange(len(al)), v) for v in (al, az))
    axis = np.c_[np.cos(A) * np.cos(Z), np.cos(A) * np.sin(Z), np.sin(A)]

    # three clocks: the tablet computer is the reference, sound and film have their own start and speed
    middle = np.exp(-((T - T[-1] / 2) / (T[-1] / 5)) ** 2)
    clock_a = AUDIO_START + T * (1 + AUDIO_PPM) + (.012 if bad("audio_clock_bends_12ms") else 0) * middle
    clock_v = VIDEO_START + T * (1 + VIDEO_PPM) + (.015 if bad("video_clock_bends_15ms") else 0) * middle

    # tablet: 200 samples per second, 200 counts per mm, a new sheet for every take, taped slightly differently
    q = np.arange(0, T[-1], .005)
    q = np.sort(np.clip(q + rng.normal(0, 1e-4, len(q)), 0, T[-1]))
    x, y, z = (np.interp(q, T, P[:, k]) for k in range(3))
    on, keep = np.interp(q, T, C.astype(float)) > .5, z < REACH
    turn, corner = np.deg2rad(rng.normal(0, 1.2)), np.array([112., 74.]) + rng.normal(0, 1., 2)
    slip = np.array([1.5, 0.]) if bad("tablet_slipped_1.5mm") else np.zeros(2)
    counts = lambda v: (np.asarray(v) @ np.array([[np.cos(turn), np.sin(turn)], [-np.sin(turn), np.cos(turn)]]) + corner) * 200
    xy = counts(np.c_[x, y] + slip + rng.normal(0, .04, (len(q), 2)))
    press = np.where(on, 1500 + 700 * np.sin(q * 3) + rng.normal(0, 60, len(q)), 0).round().astype(int)
    if bad("tablet_gaps_40ms"):
        for k in rng.choice(np.flatnonzero(on & np.roll(on, 9)), 12, replace=False):
            keep[k:k + 8] = False
    ns = lambda s: int(round((s + EPOCH) * 1e9))
    rows(folder / "tablet.csv", ["event_ns", "arrival_ns", "x_count", "y_count", "pressure", "distance"],
         [[ns(q[i]), ns(q[i]) + int(rng.uniform(3e5, 2e6)), int(round(xy[i, 0])), int(round(xy[i, 1])), press[i], int(z[i] * 10)] for i in np.flatnonzero(keep)])
    a, b = counts(CROSSES + rng.normal(0, .12, CROSSES.shape)), counts(CROSSES + slip + rng.normal(0, .12, CROSSES.shape))
    role = ["test" if i in TEST_CROSSES else "fit" for i in range(20)]
    rows(folder / "touch_points.csv", ["when", "point_id", "paper_x_mm", "paper_y_mm", "x_count", "y_count", "role"],
         [["before", f"C{i:02d}", *CROSSES[i], *a[i].astype(int), role[i]] for i in range(20)] + [["after", f"C{i:02d}", *CROSSES[i], *b[i].astype(int), "test"] for i in (0, 4, 15, 19)])

    # film: true rate 0.1 % below the label, as phones do
    place = dict(VIEWS[view], **(dict(azim=135) if fault == "side_on_camera" else {}))
    R, t = look_at(place["elev"], place["azim"], place["aim"], place["turn"])
    edge = card(place["azim"], 60. if bad("card_too_low") else place["card"]) if hidden else None
    ticks = np.round((np.arange(0, clock_v[-1] - .05, 1 / (FPS * .999))) * TICKS)
    ticks = (ticks + np.round(rng.normal(0, 2.7, len(ticks))))[ticks / TICKS >= clock_v[0]].astype(np.int64)
    if bad("frames_dropped"):
        ticks = np.delete(ticks, rng.choice(len(ticks), len(ticks) // 100, replace=False))
    now = np.interp(ticks / TICKS, clock_v, T)
    at = lambda v: np.stack([np.interp(now, T, v[:, k]) for k in range(3)], -1)
    tip, d, touching = at(P), at(axis), (np.interp(now, T, C.astype(float)) > .999) & (np.linalg.norm(at(P)[:, :2] - TARGET, axis=1) > 12)
    nudge = cv2.Rodrigues(np.deg2rad([.3, .3, 0]))[0] if fault == "camera_nudged_0.3deg" else np.eye(3)
    Rm, tm = nudge @ R, nudge @ t
    n, where = len(ticks), MARKS if marked else np.r_[MARKS[:2], END]
    uv = np.stack([project(tip + m * d, Rm, tm) + rng.normal(0, .5, (n, 2)) for m in where], 1)
    seen = np.stack([(rng.random(n) > .03) & (uv[:, k] > 0).all(1) & (uv[:, k] < [W, H]).all(1) & (marked or k == 2) for k in range(3)], 1)
    if hidden:
        seen &= np.stack([~behind(tip + m * d, -R.T @ t, edge) for m in where], 1)
    if bad("mark_1_wanders_4px"):
        uv[:, 0] += 4 * np.c_[np.sin(now * 7), np.cos(now * 7)]
    spread = np.concatenate([rng.choice(f, min(len(f), 60 // len(items) + 1), replace=False) for f in (np.flatnonzero(touching & (now > i["start"]) & (now < i["end"])) for i in items)])
    checked, tips = np.zeros(n, bool), np.zeros(n, bool)
    checked[spread] = True
    if not hidden:                                           # a person marks the filmed tip in 160 frames of the open take
        for i in items:
            f = np.flatnonzero(touching & (now > i["start"]) & (now < i["end"]))
            tips[rng.choice(f, 15 if bad("only_60_tip_labels") else 40, replace=False)] = True
    elif bad("tip_label_in_hidden_take"):
        tips[spread] = True
    checked |= tips
    tp = project(tip, Rm, tm) + rng.normal(0, .7, (n, 2))
    cell = lambda p, ok, lie=False: [f"{p[0]:.2f}", f"{p[1]:.2f}", 2 if ok else 0] if ok or lie else ["", "", 0]
    head = ["frame", "pts_ns", "checked"] + [f"{m}_{c}" for m in ("m1", "m2", "m3", "tip") for c in ("u", "v", "vis")]
    rows(folder / "frames.csv", head, [[i, int(ticks[i]) * 10 ** 9 // TICKS, int(checked[i])] + sum((cell(uv[i, k], seen[i, k], bad("lost_marks_keep_coordinates") and i % 20 < 3) for k in range(3)), [])
                                       + cell(tp[i], tips[i]) for i in range(n)])
    if not bad("second_person_missing"):
        # Preserve the original draws so the camera, sound and later takes stay
        # identical to the archived fixtures. Supplement coverage separately.
        again = np.sort(rng.choice(np.flatnonzero(checked), checked.sum() // 4, replace=False))
        off = 4. if bad("second_person_disagrees_4px") else .7

        def repeat(i, stream):
            def blur(p, ok):
                return [f"{v + stream.normal(0, off):.2f}" for v in p] if ok else ["", ""]
            return [i] + sum((blur(uv[i, k], seen[i, k]) for k in range(3)), []) + blur(tp[i], tips[i])

        repeats = [repeat(i, rng) for i in again]
        usable = checked & (seen.all(axis=1) if marked else seen[:, 2])
        if not hidden:
            usable &= tips
        extra = np.random.default_rng([n, int(take[1:]), 20261229])
        remaining = np.setdiff1d(np.flatnonzero(usable), again)
        count = max(0, checked.sum() // 4 - usable[again].sum())
        repeats.extend(repeat(i, extra) for i in extra.choice(remaining, min(len(remaining), count), replace=False))
        rows(folder / "marks_second.csv", ["frame"] + [f"{m}_{c}" for m in ("m1", "m2", "m3", "tip") for c in "uv"], sorted(repeats))
    data = []
    for when, r_, t_ in (("before", R, t), ("after", Rm, tm)):
        p = project(np.c_[CROSSES, np.zeros(20)], r_, t_) + rng.normal(0, .3, (20, 2))
        data += [[f"C{i:02d}", when, *CROSSES[i], f"{p[i, 0]:.2f}", f"{p[i, 1]:.2f}", role[i]] for i in range(20)]
    rows(folder / "camera_points.csv", ["point_id", "when", "paper_x_mm", "paper_y_mm", "u", "v", "role"], data)

    # sound: friction grows with speed, taps click, the hand also rubs a little during lifts, plus room noise
    m = int((clock_a[-1] - .1) * 48000)
    w = np.interp(np.arange(m) / 48000, clock_a, T) - .5 / 343
    speed = gaussian_filter1d(np.linalg.norm(np.gradient(P[:, :2], axis=0), axis=1) * 1000, 4)
    loud = np.where(C, .010 + .0012 * np.minimum(speed, 150), .0012 * (speed > 5))
    band = lambda v, lo, hi: sosfilt(butter(2, [lo, hi], "band", fs=48000, output="sos"), v)
    sound = band(rng.normal(size=m), 1200, 9000) * np.interp(w, T, loud, left=0, right=0)
    for k in np.flatnonzero(np.diff(C.astype(int)) == 1):
        j = int(np.searchsorted(w, T[k + 1]))
        c, hard = min(900, m - j), np.linalg.norm(P[k, :2] - TARGET) < 1
        if c > 0:
            sound[j:j + c] += band(rng.normal(size=c), 800, 9000) * np.exp(-np.arange(c) / 140) * (.5 if hard else .08)
    both = np.stack([sound + band(rng.normal(size=m), 60, 10000) * (.15 if bad("room_too_noisy") else .004) for _ in range(2)], 1)
    if bad("right_channel_clipped"):
        both[:, 1] *= 14
    pcm = (np.clip(both, -1, 1) * 32767).astype("<i2")
    with wave.open(str(folder / "audio.wav"), "wb") as h:
        h.setnchannels(2)
        h.setsampwidth(2)
        h.setframerate(48000)
        h.writeframes(pcm.tobytes())

    # what was asked and written, and how the take was set up
    data = [[f"{take}-{i:02d}", it["pair_id"], it["kind"], it["prompt_text"], it["prompt_text"], ns(it["start"]), ns(it["end"]), ""] for i, it in enumerate(items)]
    first = next(r for r in data if r[2] == "shuffled")
    if bad("written_text_missing"):
        data[2][4] = ""
    if bad("shuffle_changes_a_letter"):
        first[3] = first[4] = first[3][:-1] + ("x" if first[3][-1] != "x" else "z")
    if bad("shuffle_moves_two_letters"):
        word = next(r[3] for r in data if r[1] == first[1] and r[2] == "word")
        first[3] = first[4] = word[1] + word[0] + word[2:]
    rows(folder / "items.csv", ["item_id", "pair_id", "kind", "prompt_text", "written_text", "start_ns", "end_ns", "flags"], data)
    if bad("reviewers_saw_ink"):
        ids = [r[0] for r in data]
        items_sha = hashlib.sha256((folder / "items.csv").read_bytes()).hexdigest()
        (folder / "leak_review.json").write_text(json.dumps(dict(
            video_sha256="0" * 64,
            items_sha256=items_sha,
            reviews=[
                dict(viewer="OP01", items_viewed=ids[:5], items_with_tip_or_ink=ids[:1]),
                dict(viewer="OP02", items_viewed=ids[:5], items_with_tip_or_ink=[]),
            ],
        )))
    (folder / "take.json").write_text(json.dumps(dict(
        take_id=take, purpose="scored" if hidden else "truth_check",
        condition=dict(hiding="barrier" if hidden else "none", view="B" if bad("wrong_view_noted") else view, marks_on_pen=marked, noise="quiet"),
        camera_pose=dict(elevation_deg=place["elev"], azimuth_deg=place["azim"], distance_mm=500.), barrier_edge_mm=edge.round(1).tolist() if hidden else None,
        tap_target_mm=TARGET.tolist(), quiet_ns=[ns(.3), ns(2.6)]), indent=1))
    if video:
        film(folder / "video.mov", ticks, tip, d, Rm, tm, edge, marked, pcm)
        scan(folder / "scan.png", P, C)


# ---------------------------------------------------------------- one session
def make(out, writer=41, seed=0, fault=None, full=False, video=False):
    if fault and fault not in FAULTS:
        raise SystemExit(f"unknown fault {fault}; choose from {', '.join(FAULTS)}")
    out = Path(out)
    if out.exists():
        raise SystemExit(f"{out} exists; a session is never overwritten")
    rng, bank, jobs, used = np.random.default_rng(seed), letters(writer), [], 0
    order = rng.permutation(WORDS + ["butter", "summer", "coffee", "button", "cherry", "yellow"])
    for take, (view, marked, pairs, digits) in (PLAN if full else SHORT).items():
        strings = []
        for word in map(str, order[used:used + pairs]):
            twin = next(s for s in ("".join(rng.permutation(list(word))) for _ in range(9999)) if sum(a != b for a, b in zip(s, word)) >= 4)
            strings += [dict(pair_id=f"P{used:02d}", kind="word", prompt_text=word), dict(pair_id=f"P{used:02d}", kind="shuffled", prompt_text=twin)]
            used += 1
        strings += [dict(pair_id="", kind="digits", prompt_text="".join(map(str, rng.integers(0, 10, 6)))) for _ in range(digits)]
        apart = lambda s: all(not a["pair_id"] or a["pair_id"] != b["pair_id"] for a, b in zip(s, s[1:]))                    # twins never follow each other
        strings = next(s for s in ([strings[i] for i in rng.permutation(len(strings))] for _ in range(99999)) if apart(s))
        jobs.append((out / take, take, view, marked, strings, bank, int(rng.integers(1 << 31)), fault, video))
    out.mkdir(parents=True)
    if video:
        with ProcessPoolExecutor(len(jobs)) as pool:
            [f.result() for f in [pool.submit(make_take, *j) for j in jobs]]
    else:
        for j in jobs:
            make_take(*j)
    typed = MARKS + (np.array([0, 0, 2.]) if fault == "mark_typo_2mm" else 0)
    spread = .4 if fault == "mark_repeat_spread_0.4mm" else .04
    session = dict(
        schema_version="1.0", stage="rehearsal", writer=dict(id=f"W{writer:03d}", handedness="right", first_script="Latin"), session_id="S01", recorded_utc="2026-12-27T09:00:00Z",
        consent=dict(form_version="rehearsal-no-participant", research_use=True, external_ai_upload=False, publish_path=False, publish_video=False),
        camera=dict(phone_model="simulated", app="simulated", width_px=W, height_px=H, fps_nominal=FPS, shutter_s=.001, locked=["focus", "exposure", "white_balance", "lens"], stabilization=False,
                    intrinsics=dict(fx=K[0, 0], fy=K[1, 1], cx=K[0, 2], cy=K[1, 2], dist=DIST.tolist(), views_fit=20, views_test=5, test_rms_px=.31), line_delay_us=0.),
        audio=dict(rate_hz=48000, codec="pcm", processing_off=True, distance_mm=500.), tablet=dict(model="simulated PTH-660", driver="simulated", counts_per_mm=200., acceptance_report="none: simulated"),
        pen=dict(model="simulated", refill_id="R01", length_mm=0. if fault == "pen_length_zero" else END, mark_from_tip_mm=typed.tolist(),
                 mark_repeats_mm=[(typed + d).round(3).tolist() for d in (-spread / 2, 0., spread / 2)], straight=True),
        paper=dict(gsm=80., sheets=1, writing_box_mm=[90., 80.]), operator_id="OP00", notes="Simulated. No participant, no camera, no tablet.")
    (out / "session.json").write_text(json.dumps(session, indent=1))
    sums(out)
    if fault == "file_changed_after_checksum":
        p = out / "T01" / "tablet.csv"
        p.write_text(p.read_text() + "\n")
    return out


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--out", required=True)
    a.add_argument("--full", action="store_true")
    a.add_argument("--video", action="store_true")
    a.add_argument("--fault", help=", ".join(FAULTS))
    a.add_argument("--writer", type=int, default=41)
    a.add_argument("--seed", type=int, default=0)
    v = a.parse_args()
    print("wrote", make(v.out, v.writer, v.seed, v.fault, v.full, v.video))

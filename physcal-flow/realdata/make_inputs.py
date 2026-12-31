"""Prepare one local, de-identified clip per item of a marked, hidden lab take.

No upload is performed. Use an independently reviewed interval of complete card
coverage in stored video PTS nanoseconds. Keep the link manifest private.
"""
import argparse
import csv
from fractions import Fraction
import json
from pathlib import Path
import secrets
import tempfile
import wave

import av
import numpy as np

if __package__:
    from . import validate_session as qa
    from . import export_session as ex
    from . import review_evidence
    from . import track_marks
else:
    import validate_session as qa
    import export_session as ex
    import review_evidence
    import track_marks

NS = 1_000_000_000
PAD = 250_000_000


def require(ok, message):
    if not ok:
        raise ValueError(message)


def policy(session, take, mode):
    consent = session["consent"]
    if consent.get("research_use") is not True:
        raise PermissionError("Research use was not authorized")
    if mode == "ai" and consent.get("external_ai_upload") is not True:
        raise PermissionError("No consent for external AI inputs")
    if mode == "ai" and session.get("stage") not in ("pilot", "main"):
        raise PermissionError("AI preparation is limited to pilot or main sessions")
    require(mode in {"local", "ai"}, "Unknown destination")
    require(take["purpose"] == "scored" and take["condition"]["hiding"] == "barrier",
            "Only scored, physically shielded takes are permitted")


def plan(rows, taps, covered, video_to_tablet):
    """All bounds are closed for overlap checks. Reject the entire take on a conflict."""
    ids = [r["item_id"] for r in rows]
    require(len(rows) > 0 and len(set(ids)) == len(ids) and all(ids), "Bad item IDs")
    times = [(int(r["start_ns"]), int(r["end_ns"])) for r in rows]
    require(all(a < b for a,b in times) and times == sorted(times), "Invalid item times")
    require(len(taps) == 3 and all(b >= a for a,b in taps), "Need three tap intervals")
    require(covered and all(type(a) is int and type(b) is int and a < b for a,b in covered),
            "Missing or invalid reviewed card intervals")
    card = [(round(video_to_tablet(a / NS) * NS), round(video_to_tablet(b / NS) * NS))
            for a,b in covered]
    windows = []
    for i,(start,end) in enumerate(times):
        a,b = start-PAD, end+PAD
        require(all(j == i or b < x or a > y for j,(x,y) in enumerate(times)),
                "Window touches another string")
        require(all(b < x or a > y for x,y in taps), "Window touches tap group")
        require(any(x <= a and b <= y for x,y in card), "Card coverage not confirmed")
        require(not windows or windows[-1][1] < a, "Overlapping padded windows")
        windows.append((a,b))
    return windows


def invert(clock, t):
    return (t - clock["to_tablet"](0.)) * (1 + clock["ppm"] * 1e-6)


def timing(folder, session, take, tracks):
    # Human edits to frames.csv must never affect a reader's inputs.
    require(tracks.name != "frames.csv", "Need an uncorrected tracking file")
    marks,_ = qa.table(tracks)
    require("checked" not in marks and all(f"m{j}_confidence" in marks for j in (1,2,3)),
            "Expected automatic tracks")
    pts = marks["pts_ns"].astype(np.int64)
    require(len(pts) > 1 and np.all(np.diff(pts) > 0) and
            np.array_equal(marks["frame"], np.arange(len(pts))), "Invalid frame sequence")
    tablet,_ = qa.table(folder/"tablet.csv")
    touch = qa.crosses(folder/"touch_points.csv")
    fit = (touch["when"] == "before") & (touch["role"] == "fit")
    cal = qa.fit_affine(np.c_[touch["x_count"],touch["y_count"]][fit],
                        np.c_[touch["paper_x_mm"],touch["paper_y_mm"]][fit])
    xy = cal(np.c_[tablet["x_count"],tablet["y_count"]])
    t = tablet["event_ns"] / NS
    down = tablet["pressure"] > 0
    target = take["tap_target_mm"]
    taps = qa.tablet_taps(t,down,xy,target)
    # Include sustained contacts and the pauses *within* each tap group.
    near = t[down & (np.linalg.norm(xy-target,axis=1) < 8)]
    groups = np.split(near, np.flatnonzero(np.diff(near)>2.5)+1)
    require(len(groups)==3 and all(len(g) for g in groups), "Ambiguous tap groups")
    spans = [(round((g[0]-.10)*NS),round((g[-1]+.10)*NS)) for g in groups]
    with wave.open(str(folder/"audio.wav")) as source:
        fs,n = source.getframerate(),source.getnchannels()
        require(fs==48000 and source.getsampwidth()==2 and n in (1,2), "Expected mono or stereo PCM16")
        pcm = np.frombuffer(source.readframes(source.getnframes()),"<i2").reshape(-1,n)
    clicks,_ = qa.audio_events(pcm[:,0].astype(float)/32768.,fs)
    stops = qa.video_events(pts/NS, [qa.points(marks,f"m{j}") for j in (1,2,3)])
    video = qa.fit_clock(taps,stops)
    audio = qa.fit_clock(taps,clicks,session["audio"]["distance_mm"]/343000.)
    for name,clock,limit in (("video",video,4),("sound",audio,3)):
        require(clock and min(clock["found"])>=6 and clock["median"]<=limit and
                clock["p75"]<=2*limit and abs(clock["ppm"])<=600, f"Unreliable {name} synchronization")
    return spans,pts,video,audio,pcm


def encode(movie, root, windows, pts, video, audio, pcm, camera, mode):
    """Decode the original once. Rebuild streams from pixels and PCM only."""
    tick = Fraction(1,1_000_000)
    with av.open(str(movie)) as src:
        decoded = enumerate(src.decode(video=0))
        len_seen = 0
        def next_frame():
            nonlocal len_seen
            try:
                i,f = next(decoded)
            except StopIteration:
                return len(pts),None
            require(i<len(pts) and f.pts is not None and int(f.pts*f.time_base*NS)==pts[i],
                    "Automatic tracks do not match video timestamps")
            len_seen += 1
            return i,f
        i,frame = next_frame()
        for a,b in windows:
            start = invert(video,a/NS)
            end = invert(video,b/NS)
            require(pts[0]/NS <= start < end <= pts[-1]/NS, "Incomplete video coverage")
            j,k = [int(np.ceil(invert(audio,t/NS)*48000)) for t in (a,b)]
            require(0<=j<k<=len(pcm), "Incomplete audio coverage")
            dest = root/secrets.token_hex(16)
            dest.mkdir(mode=0o700)
            while frame is not None and pts[i]/NS < start:
                i,frame = next_frame()
            count = 0
            with av.open(str(dest/"clip.mp4"),"w",options={"fflags":"+bitexact"}) as dst:
                stream = dst.add_stream("libx264", rate=120, options={"preset":"ultrafast","crf":"16","bf":"0"})
                stream.codec_context.width,stream.codec_context.height = src.streams.video[0].codec_context.width,src.streams.video[0].codec_context.height
                stream.codec_context.pix_fmt = "yuv420p"
                stream.codec_context.time_base = tick
                stream.codec_context.thread_count = 3
                layout = "stereo" if pcm.shape[1]==2 else "mono"
                sound = dst.add_stream("aac",rate=48000,layout=layout)
                # No adjacent samples are sent to either encoder.
                while frame is not None and pts[i]/NS < end:
                    data = frame.to_ndarray(format="yuv420p")
                    clean = av.VideoFrame.from_ndarray(data,format="yuv420p")
                    clean.pts,clean.time_base = round((pts[i]/NS-start)*1e6),tick
                    dst.mux(stream.encode(clean))
                    count += 1
                    i,frame = next_frame()
                require(count>0, "Empty clip")
                dst.mux(stream.encode())
                for m in range(j,k,1024):
                    block = pcm[m:min(m+1024,k)].reshape(1,-1).copy()
                    af = av.AudioFrame.from_ndarray(block,format="s16",layout=layout)
                    af.sample_rate,af.pts,af.time_base = 48000,m-j,Fraction(1,48000)
                    dst.mux(sound.encode(af))
                dst.mux(sound.encode())
            if mode=="local":
                offset = invert(audio,a/NS) - j/48000
                public = dict(camera, audio_minus_video_s=offset,
                              audio_per_video_second=(1+audio["ppm"]*1e-6)/(1+video["ppm"]*1e-6))
                (dest/"camera.json").write_text(json.dumps(public,allow_nan=False)+"\n")
            yield dest.name,count
        while frame is not None:
            i,frame = next_frame()
        require(i==len(pts) and len(pts)==len_seen, "Incomplete movie")

def prepare(folder, tracks, card_file, mode, *, original=None, permission=None):
    session = json.loads((folder.parent/"session.json").read_text())
    take = json.loads((folder/"take.json").read_text())
    policy(session,take,mode)
    if mode == "ai":
        if __package__:
            from . import provenance
        else:
            import provenance
        if original is None or permission is None:
            raise PermissionError("Supply original acquisition and current permission records")
        provenance.authorize(folder.parent, original, permission)
        checked, _ = qa.check_session(folder.parent)
        require(not checked.failed and not checked.open, "AI preparation requires a complete, passing session")
    # Bind the reviewed ranges and the roster to the frozen recording.
    ex.checked_json(folder.parent,"session")
    ex.checked_json(folder,"take")
    require(take["take_id"] == folder.name, "Incorrect take")
    require(take["condition"]["marks_on_pen"], "This clock detector needs all three rings")
    report = qa.Report(folder.parent.name)
    qa.check_sums(folder.parent, report)
    require(not report.failed and not report.open, "Unverified session checksums")
    movie, = folder.glob("video.*")
    order = track_marks.verify_order(movie, tracks, take["condition"]["view"])
    review = json.loads(card_file.read_text())
    require(review["video_sha256"] == qa.digest(movie), "Wrong card review for movie")
    with (folder/"items.csv").open(newline="") as f:
        rows = list(csv.DictReader(f))
    if session["stage"] != "rehearsal":
        require(len(rows)==20, "Incomplete take")
        expected = ex.bounds(folder,take["tap_target_mm"],len(rows))
        require(expected == [(int(r["start_ns"]),int(r["end_ns"])) for r in rows],
                "Item boundaries disagree with tablet contact")
    if session["stage"] != "rehearsal":
        approved, detail = review_evidence.leak_status(folder, rows, qa.CLIPS_VIEWED)
        require(approved is True, f"Leak review incomplete or failed. {detail}")
    spans,pts,v,a,pcm = timing(folder,session,take,tracks)
    index = order["order_frame"]
    require(type(index) is int and 0 <= index < len(pts)
            and v["to_tablet"](pts[index]/NS) * NS < min(int(row["start_ns"]) for row in rows),
            "Band order must be verified before writing")
    windows = plan(rows,spans,review["card_present_pts_ns"],v["to_tablet"])
    cam = qa.Camera(session,qa.crosses(folder/"camera_points.csv", camera=True))
    lens = session["camera"]["intrinsics"]
    camera = dict(lens={k:lens[k] for k in ("fx","fy","cx","cy","dist")},
                  world_to_camera_R=cam.R.tolist(), world_to_camera_t_mm=cam.t.tolist(),
                  mark_from_tip_mm=session["pen"]["mark_from_tip_mm"] if take["condition"]["marks_on_pen"] else [])
    return rows,(movie,windows,pts,v,a,pcm,camera)


def build(folder,tracks,card_file,mode,out, *, original=None, permission=None):
    require(not out.exists(), "Destination exists")
    require(not out.resolve().is_relative_to(folder.parent.resolve()), "Write outside the source session")
    rows,(movie,*args) = prepare(folder,tracks,card_file,mode, original=original, permission=permission)
    # Failed exports must never leave a partly usable clip collection.
    with tempfile.TemporaryDirectory(dir=out.parent) as scratch:
        stage = Path(scratch)/"export"
        clips = stage/"inputs"
        clips.mkdir(parents=True)
        stage.chmod(0o700)
        pairs = list(encode(movie,clips,*args,mode))
        with (stage/"PRIVATE.csv").open("x",newline="") as fp:
            w = csv.writer(fp)
            w.writerow(["item_id","random_id","frames"])
            for row,(key,n) in zip(rows,pairs,strict=True):
                w.writerow([row["item_id"],key,n])
        stage.rename(out)
    print(len(rows),"clips prepared locally. Keep PRIVATE.csv separate from reader inputs.")


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("take","tracks","card_review","out"):
        parser.add_argument(name,type=Path)
    parser.add_argument("--mode",choices=("local","ai"),required=True)
    parser.add_argument("--original",type=Path,help="Original acquisition directory, required for AI")
    parser.add_argument("--permission",type=Path,help="Current permission record, required for AI")
    args = parser.parse_args()
    build(args.take,args.tracks,args.card_review,args.mode,args.out,
          original=args.original, permission=args.permission)

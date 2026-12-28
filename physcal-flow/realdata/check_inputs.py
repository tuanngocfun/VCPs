"""Offline tests with the full_v5 synthetic movie. No external service is contacted."""
import argparse
import csv
import json
from pathlib import Path
import tempfile

import av
import numpy as np

if __package__:
    from . import make_inputs as m
else:
    import make_inputs as m


def rejects(fn, *args):
    try:
        fn(*args)
    except (ValueError,PermissionError):
        return
    raise AssertionError("Expected rejection")


def negative_checks():
    a = m.NS
    clips = [dict(item_id='1',start_ns=3*a,end_ns=4*a),dict(item_id='2',start_ns=6*a,end_ns=7*a)]
    groups = [(0,a),(5*a,5*a+10),(8*a,9*a)]
    card = [(a,10*a)]
    identity = lambda s:s
    assert len(m.plan(clips,groups,card,identity))==2
    rejects(m.plan,clips,groups,[(a,4*a),(4*a+1,9*a)],identity)
    rejects(m.plan,clips,[(0,a),(4*a+m.PAD,5*a),(8*a,9*a)],card,identity)
    rejects(m.plan,[clips[0],dict(clips[1],start_ns=4*a+m.PAD)],groups,card,identity)
    take = {"purpose":"scored","condition":{"hiding":"barrier"}}
    for consent in ({},{"research_use":False,"external_ai_upload":True},{"research_use":True}):
        rejects(m.policy,{"consent":consent},take,"ai")
    print("Neighbor, tap, interrupted card and consent refusals passed")


def run(take,tracks,work,full):
    with tempfile.TemporaryDirectory(dir=work) as name:
        tmp = Path(name)
        session = json.loads((take.parent/"session.json").read_text())
        assert session["stage"] == "rehearsal" and session["consent"]["external_ai_upload"] is False
        out = tmp/"output"
        card = tmp/"card.json"
        movie = take/"video.mov"
        # A fixed card is drawn into every single frame of the example hidden take.
        with tracks.open() as f:
            timeline = [int(r["pts_ns"]) for r in csv.DictReader(f)]
        cover = [[timeline[0],timeline[-1]]]
        card.write_text(json.dumps(dict(video_sha256=m.qa.digest(movie),card_present_pts_ns=cover)))
        rejects(m.build,take,tracks,card,"ai",out)
        assert not out.exists()
        rejects(m.prepare,take,take/"frames.csv",card,"local")
        rows,(movie,windows,pts,v,a,pcm,camera) = m.prepare(take,tracks,card,"local")
        assert len(rows)==len(windows)==20
        for label,clock in (("video",v),("audio",a)):
            print(label,{k:float(clock[k]) for k in ("ppm","median","p75")},clock["found"])
        if not full:
            print("20 windows ready. Encoding not requested.")
            return
        m.build(take,tracks,card,"local",out)
        with (out/"PRIVATE.csv").open() as f:
            mapping = list(csv.DictReader(f))
        assert len(mapping)==len(rows)
        for r,(lo,hi) in zip(mapping,windows,strict=True):
            folder = out/"inputs"/r["random_id"]
            assert {p.name for p in folder.iterdir()} == {"clip.mp4","camera.json"}
            public = json.loads((folder/"camera.json").read_text())
            assert set(public)=={"lens","world_to_camera_R","world_to_camera_t_mm","mark_from_tip_mm",
                                  "audio_minus_video_s","audio_per_video_second"}
            start,end = m.invert(v,lo/m.NS),m.invert(v,hi/m.NS)
            expected = pts[(pts/m.NS>=start)&(pts/m.NS<end)]/m.NS
            assert len(expected)==int(r["frames"])
            with av.open(str(folder/"clip.mp4")) as f:
                assert len(f.streams.audio)==len(f.streams.video)==1
                assert not set(f.metadata) & {"creation_time","location","title","comment"}
                observed = np.array([float(p.pts*p.time_base) for p in f.demux(f.streams.video[0]) if p.pts is not None])
                assert abs(float(f.streams.audio[0].duration*f.streams.audio[0].time_base)-(hi-lo)/m.NS)<.025
                np.testing.assert_allclose(observed-observed[0],expected-expected[0],atol=2e-6,rtol=0)
        print("Verified",len(mapping),"local clips with synchronized audio and relative frame times")


if __name__=="__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for key in ("take","tracks","work"):
        p.add_argument(key,type=Path)
    p.add_argument("--full",action="store_true")
    args = p.parse_args()
    negative_checks()
    run(args.take,args.tracks,args.work,args.full)

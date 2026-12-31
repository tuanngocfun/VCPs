"""Synthetic, local-only tests of the Step 2 stimulus and answer formats."""
import csv
import itertools
import json
import random
from collections import Counter

import pytest

from realdata import make_prompts as mp
from realdata import score


def pools():
    words = ["".join(p) for p in itertools.islice(itertools.permutations("abcdefg", 6), 469)]
    return words[:100], words[100:]


def build(w="W001", stage="main"):
    return mp.build(stage, w, "S01", 17, pools(), {"listen"})


def test_takes_and_splits(tmp_path):
    raw = tmp_path/"ngsl.csv"
    raw.write_text("## comments\n" + "\n".join(w+",ignored" for group in pools() for w in group))
    dev, main = mp.pool(raw)
    assert len(dev) == 100 and len(main) == 369 and not set(dev).intersection(main)
    assert build() == build()
    assert build()["T01"] != build("W002")["T01"]
    assert list(build("W002")) == ["T00","T04","T01","T02","T03"]
    assert list(build(stage="self")) == ["T00","T01"]
    for stage in ("main","pilot","self"):
        allowed = pools()[int(stage == "main")]
        takes = build(stage=stage)
        strings = [s for rows in takes.values() for _,_,_,s in rows]
        assert len(set(strings)) == len(strings)
        for name, rows in takes.items():
            a, b = mp.PLAN[name]
            assert Counter(r[2] for r in rows) == Counter(word=a, shuffled=a, digits=b)
            assert all(not x[1] or x[1] != y[1] for x,y in zip(rows, rows[1:]))
            for _, pair, kind, s in rows:
                if kind == "word":
                    assert s in allowed
                    other, = [w for _,p,k,w in rows if p == pair and k == "shuffled"]
                    assert sorted(s) == sorted(other)
                    assert sum(a != b for a,b in zip(s,other)) >= 4
                if kind == "digits":
                    assert len(s) == 6 and s.isdigit()


def test_dictionary():
    rng = random.Random(17)
    free = mp.twin("silent", set(), rng)
    assert mp.twin("silent", {free, "listen"}, random.Random(17)) not in {free, "listen"}
    with pytest.raises(ValueError):
        mp.twin("aaaaaa", set(), rng)


def session(tmp_path, writer="W001", allow=True, flagged=False):
    folder = tmp_path/writer
    folder.mkdir()
    def metadata(stage):
        (folder/"session.json").write_text(json.dumps(dict(stage=stage, writer=dict(id=writer),
            consent=dict(research_use=True,external_ai_upload=allow))))
    metadata("main")
    answers = []
    for take, rows in build(writer).items():
        if take not in ("T01","T02"):
            continue
        (folder/take).mkdir()
        with (folder/take/"items.csv").open("w", newline="") as f:
            out = csv.writer(f)
            out.writerow("item_id pair_id kind prompt_text written_text flags".split())
            for item, pair, kind, prompt in rows:
                bad = flagged and kind == "word" and pair.endswith("00")
                out.writerow([item,pair,kind,prompt,prompt,"unclear" if bad else ""])
                for method in ("p0","p1","clip","path"):
                    ai = method in ("clip", "path")
                    if ai and (not allow or kind == "digits"):
                        continue
                    for run in range(1,4 if ai else 2):
                        miss = method == "p0" or (method == "clip" and kind == "shuffled" and run == 1)
                        answers.append(dict(writer=writer,take=take,item_id=item,method=method,run=run,
                                            prediction=prompt[:-1] if miss else prompt))
    return folder, answers, metadata


def test_questions_and_consent(tmp_path):
    a,x,_ = session(tmp_path, flagged=True)
    b,y,_ = session(tmp_path,"W002")
    c,z,_ = session(tmp_path,"W003",allow=False)
    result = score.score([a,b,c], x+y+z)
    assert result["q1_gain"]["n"] == 3
    assert result["q2_extra_word_advantage"]["n"] == 2
    assert result["q1_gain"]["ci97_5_pp"] == pytest.approx([100/6]*2)
    assert result["q2_extra_word_advantage"]["ci97_5_pp"] == pytest.approx([100/18]*2)
    assert (result["q1_dropped"], result["q2_dropped"], result["q2_ineligible"]) == (0,4,1)
    with pytest.raises(ValueError,match="permission"):
        score.score([c], [dict(z[0], method="clip")])


def test_missing_responses_and_bad_inputs(tmp_path):
    a,x,meta = session(tmp_path)
    assert score.cer("A b C", "abc") == 0
    assert score.cer("abcdef","abcdeff") == 1/6
    assert score.cer("abc",None) == score.cer("abc", "abcdefgh") == 1
    row = score.score([a], [])["per_writer"][0]
    assert row["p0_cer"] == row["p1_cer"] == 1
    assert row["missing_or_blank"] == {"p0":24, "p1":24, "clip":96, "path":96}
    assert score.interval([3])["ci97_5_pp"] is None
    # t(2) at the 98.75th percentile has a closed form.
    half = (2*.975**2 / (1-.975**2))**.5 / 3**.5
    assert score.interval([2,3,4])["ci97_5_pp"] == pytest.approx([3-half,3+half])
    with pytest.raises(ValueError,match="Duplicate"):
        score.score([a], x+x)
    with pytest.raises(ValueError,match="one session"):
        score.score([a,a], x)
    meta("self")
    with pytest.raises(ValueError,match="Never score"):
        score.score([a], x)

"""Build private print lists for the recording protocol. No network access.

Use the same NGSL 1.2 file for every stage. Keep the output away from readers
and out of Git. Print the .txt lists, never the CSV files with pair labels.
"""
import argparse
import csv
import hashlib
import itertools
import json
import random
import re
import subprocess
import tempfile
from pathlib import Path

SOURCE = Path("/data/ngocnt/physcal-review/data/ngsl_1.2_research.csv")
PLAN = {"T00": (2, 0), "T01": (8, 4), "T02": (8, 4), "T04": (10, 0), "T03": (10, 0)}


def pool(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        words = {r[0].strip().lower() for r in csv.reader(f) if r and not r[0].startswith("##")}
    words = {w for w in words if re.fullmatch("[a-z]{6}", w)}
    if len(words) != 469:
        raise ValueError(f"Expected 469 six-letter NGSL entries, found {len(words)}")
    # This partition cannot change with the writer, session or sampling seed.
    ranked = sorted(words, key=lambda w: hashlib.sha256(("physcal-v1:" + w).encode()).digest())
    return ranked[:100], ranked[100:]


def dictionary(path=None):
    if path:
        text = path.read_text(encoding="utf-8-sig")
    else:
        # No user profile, plugins, spell file downloads, swap files or viminfo.
        # Some Vim builds silently skip :spelldump in Ex mode. Use a private
        # directory and a regular output file, with no user startup scripts.
        with tempfile.TemporaryDirectory() as tmp:
            cmd = Path(tmp)/"dump.vim"
            cmd.write_text("set nomore\nset spelllang=en\nset spell\nsilent spelldump\n"
                           "call writefile(getline(1, '$'), 'english.txt')\nqa!\n")
            subprocess.run(["vim","-Nu","NONE","-i","NONE","-n","--not-a-term","-X","-S",str(cmd)],
                           cwd=tmp, stdin=subprocess.DEVNULL, capture_output=True, check=True, timeout=60)
            text = (Path(tmp)/"english.txt").read_text(encoding="utf-8")
    banned = {line.split("/", 1)[0].strip().lower() for line in text.splitlines()}
    banned = {w for w in banned if re.fullmatch("[a-z]{6}", w)}
    if len(banned) < 5000 or not {"listen", "silent"} <= banned:
        raise ValueError("Provide a large English dictionary with --dictionary (UTF-8, one entry per line)")
    return banned


def twin(word, blocked, rng):
    choices = sorted({"".join(s) for s in itertools.permutations(word)
                      if sum(x != y for x, y in zip(word, s)) >= 4} - blocked)
    if not choices:
        raise ValueError("No safe shuffle. Check the dictionary before generating lists.")
    return rng.choice(choices)


def digit_string(rng, used):
    while True:
        s = f"{rng.randrange(1000000):06d}"
        # Avoid plausible compact calendar dates in six-digit formats.
        a, b, c = int(s[:2]), int(s[2:4]), int(s[4:])
        if s not in used and not any(1 <= m <= 12 and 1 <= d <= 31
                                     for m, d in [(a, b), (b, a), (b, c)]):
            return s


def build(stage, writer, session, seed, pools, banned):
    if stage not in ("self", "pilot", "main") or not re.fullmatch("W[0-9]{3}", writer):
        raise ValueError("Expected self, pilot or main with pseudonymous writer ID Wnnn")
    if not re.fullmatch("S[0-9]{2}", session):
        raise ValueError("Expected session ID Snn")
    rng = random.Random(f"v1/{stage}/{writer}/{session}/{seed}")
    order = list(PLAN)
    if stage == "self":
        order = ["T00", "T01"]
    elif int(writer[1:]) % 2 == 0:
        order = ["T00", "T04", "T01", "T02", "T03"]
    words = rng.sample(pools[int(stage == "main")], sum(PLAN[k][0] for k in order))
    blocked = banned.union(*pools)
    result = {}
    for take in order:
        pairs, digits = PLAN[take]
        rows = []
        for i in range(pairs):
            word = words.pop()
            shuffled = twin(word, blocked, rng)
            blocked.add(shuffled)
            pair = f"{take}-P{i:02d}"
            rows.extend([(pair, "word", word), (pair, "shuffled", shuffled)])
        for _ in range(digits):
            s = digit_string(rng, blocked)
            blocked.add(s)
            rows.append(("", "digits", s))
        for _ in range(10000):
            rng.shuffle(rows)
            if all(not a[0] or a[0] != b[0] for a, b in zip(rows, rows[1:])):
                break
        else:
            raise RuntimeError("Could not separate twins")
        result[take] = [(f"{take}-{i:02d}", *r) for i, r in enumerate(rows)]
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--stage", required=True, choices=["self", "pilot", "main"])
    p.add_argument("--writer", required=True)
    p.add_argument("--session", required=True)
    p.add_argument("--seed", type=int, required=True)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--ngsl", type=Path, default=SOURCE)
    p.add_argument("--dictionary", type=Path, help="UTF-8 word list. Default is the local Vim English spelling dictionary")
    a = p.parse_args()
    pools, banned = pool(a.ngsl), dictionary(a.dictionary)
    result = build(a.stage, a.writer, a.session, a.seed, pools, banned)
    a.out.mkdir(mode=0o700, parents=True, exist_ok=False)
    for take, rows in result.items():
        with (a.out / f"{take}.csv").open("x", newline="") as output:
            w = csv.writer(output)
            w.writerow(["item_id", "pair_id", "kind", "prompt_text"])
            w.writerows(rows)
        (a.out / f"{take}.txt").write_text("".join(f"{i:02d}  {r[-1]}\n" for i, r in enumerate(rows, 1)))
    manifest = dict(stage=a.stage, writer=a.writer, session=a.session, seed=a.seed, order=list(result),
                    ngsl="New General Service List 1.2, CC BY-SA 4.0, https://www.newgeneralservicelist.com/",
                    ngsl_sha256=hashlib.sha256(a.ngsl.read_bytes()).hexdigest(),
                    dictionary_entries=len(banned), dictionary="file" if a.dictionary else "vim en",
                    dictionary_sha256=hashlib.sha256("\n".join(sorted(banned)).encode()).hexdigest(),
                    reserved_sha256=hashlib.sha256("\n".join(pools[0]).encode()).hexdigest())
    (a.out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print("Private lists created for", ", ".join(result), "using", len(banned), "six-letter dictionary entries")


if __name__ == "__main__":
    main()

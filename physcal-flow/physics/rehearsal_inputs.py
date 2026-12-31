"""Prepare simulated observations. Fit the contact model once on the fitting split."""
from concurrent.futures import ProcessPoolExecutor
import json
import os
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from physics.rehearsal_geometry import solve


def completed(name):
    loops = Path(os.environ["CAMPAIGN_DIR"]) / "loops"
    paths = [p / "results" for p in sorted(loops.glob(f"loop-*_{name}"))
             if json.loads((p / "loop.json").read_text())["status"] == "passed"]
    if not paths:
        raise RuntimeError(f"Missing successful {name} stage")
    return paths[-1]


def observations(args):
    uv, visible, loud, R, t, K, marks = args
    if np.any(uv[~visible]):
        raise ValueError("Lost mark with nonzero coordinates")
    pix = ((uv - [540., 1100.]) / 200.) * visible[..., None]
    # Derived image motion uses observed points on both sides of a gap.
    filled = np.zeros_like(uv)
    for j in range(3):
        ok = np.flatnonzero(visible[:, j])
        if ok.size:
            for k in range(2):
                filled[:, j, k] = np.interp(np.arange(len(uv)), ok, uv[ok, j, k])
    velocity = np.linalg.norm(np.gradient(filled, axis=0), axis=2).mean(1)
    signal = np.stack([loud, np.log1p(velocity)], axis=1)
    lift = np.lib.stride_tricks.sliding_window_view(np.pad(signal, ((2, 2), (0, 0)),
                                                           mode="edge"), 5, axis=0)
    geom = solve(uv, visible, R, t, K, marks)
    # Every image feature derives solely from this clip's three image tracks.
    centered = (filled - filled.mean(0)) / 60.
    x = np.column_stack([pix.reshape(len(uv), 6), visible, centered.reshape(len(uv), 6)])
    return x.astype('f'), lift.reshape(len(uv), -1).copy(), geom.astype('f')


def examples(d):
    start = 0
    for i, n in enumerate(d['lengths']):
        yield tuple(d[k][start:start+n] for k in ('uv','visible','loud')) + tuple(
            d[k][i] for k in ('R','t','K','marks'))
        start += n
    if start != len(d['uv']):
        raise ValueError("Bad frame count")


def main():
    root = completed('data')
    out = Path(os.environ['RESULTS_DIR'])
    seen = set()
    with ProcessPoolExecutor(max_workers=4) as pool:
        for name, nw, nclip in [('fit', 32, 128), ('dev', 8, 50), ('test', 20, 50)]:
            with np.load(root / f'{name}.npz') as archive:
                keys = ['writer','uv','visible','loud','R','t','K','marks','lengths']
                d = {k: archive[k] for k in keys}
                if name == 'fit':
                    target = archive['contact']
            writers, counts = np.unique(d['writer'], return_counts=True)
            if len(writers) != nw or (counts != nclip).any() or seen.intersection(writers):
                raise ValueError("Incorrect writer split")
            seen.update(writers)
            x, lifts, geo = [np.concatenate(v) for v in zip(*pool.map(observations, examples(d), chunksize=12))]
            if name == 'fit':
                detector = LogisticRegression(max_iter=250, random_state=101)
                detector.fit(lifts[::8], target[::8])
                np.savez(out/'detector.npz', coef=detector.coef_, bias=detector.intercept_)
            contact = detector.predict(lifts).astype(bool)
            values = np.column_stack([x, contact, geo / 20]).astype('f')
            if not np.isfinite(values).all():
                raise ValueError('Nonfinite features')
            np.savez(out/f'{name}.npz', features=values, contact=contact, geometry=geo,
                     lengths=d['lengths'], writer=d['writer'])
            print(name, values.shape, 'frames', flush=True)


if __name__ == "__main__":
    main()

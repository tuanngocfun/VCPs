"""Artificial relative clock offsets on recorded and already time-normalized OnHW streams."""
import hashlib
import json
import os
from pathlib import Path

import numpy as np
from threadpoolctl import threadpool_limits

from eval import robustness_kernel as kr
from eval.review_io import output, write_json
from eval.review_scores import csv_file
from models import robustness_real as real


LIMIT = 16
SEED = 7259116


def shift(positions, delays):
    rows = np.arange(len(positions))[:, None]
    t = np.arange(positions.shape[1])
    return positions[rows, (t-delays[:, None]).clip(0, len(t)-1)]


def estimate(predicted, observed, limit=LIMIT):
    """Compare only the received central pen samples. No candidate sees endpoint padding."""
    t = np.arange(limit, predicted.shape[1]-limit)
    lags = np.array(sorted(range(-limit, limit+1), key=abs))
    loss = np.stack([np.mean((predicted[:, t-d]-observed[:, t])**2, (1, 2)) for d in lags])
    return lags[np.argmin(loss, axis=0)]


def predict_pen(train, val, model):
    """Fit a camera-to-sensor regression without tablet targets or validation shifts."""
    x = (train-model["mean"])/model["scale"]
    y = (val-model["mean"])/model["scale"]
    a, b = x[:, kr.STEPS].copy(), y[:, kr.STEPS].copy()
    a[..., 4:] = b[..., 4:] = 0.
    # Camera kernel settings fixed by the preceding training-only modalities experiment.
    gram = kr.kernel(kr.distances(a, a), 2., 1.)
    dual = kr.fit_dual(gram, x[..., 4:].reshape(len(x), -1), np.ones(len(x)), .1)
    return (kr.kernel(kr.distances(b, a), 2., 1.) @ dual).reshape(len(y), 100, 13)


def main():
    base = Path(os.environ["ROBUSTNESS_LOOPS"])
    os.environ["REVIEW_LOOPS"] = str(base)
    stage = base/"loop-013_kernel"/"results"
    manifest = json.loads((stage/"kernel_manifest.json").read_text())
    model_path = stage/"kernel_model.npz"
    if hashlib.sha256(model_path.read_bytes()).hexdigest() != manifest["model_sha256"]:
        raise ValueError("Frozen kernel changed")
    with np.load(model_path, allow_pickle=False) as f:
        model = dict(f)
    train, val, info = real.load_data()
    for key in ("train", "val"):
        assert manifest[key]["sha256"] == info[key]["sha256"]
    x = kr.features(val)
    groups = val["group"]
    n = int(groups.max())+1
    delay = np.random.default_rng(SEED).integers(-LIMIT, LIMIT+1, n)[groups]
    residual = np.random.default_rng(SEED+1).choice([-1, 1], size=n)[groups]
    scores, contrasts, cases = [], [], {}
    predicted = predict_pen(kr.features(train), x, model)
    weights = np.random.default_rng(SEED+2).multinomial(n, np.full(n, 1/n), 4000)/n
    for condition, d in (("aligned", np.zeros_like(delay)), ("random", delay)):
        incoming = shift(x[..., 4:], d)
        est = estimate(predicted, (incoming-model["mean"][4:])/model["scale"][4:])
        for method, correction in [("raw", np.zeros_like(d)), ("blind", est),
                                   ("known", d), ("one_step_error", d+residual)]:
            joined = np.concatenate([x[..., :4], shift(incoming, -correction)], axis=2)
            gram = kr.kernel(kr.distances(kr.standardize(joined, model), model["support"]),
                             model["gamma"], model["camera_weight"])
            losses = kr.evaluate(gram, model["dual"], model["prior"], val)
            if condition == "aligned" and method == "raw":
                with np.load(stage/"kernel_cases.npz", allow_pickle=False) as original:
                    np.testing.assert_allclose(losses, original["clean"], rtol=1e-8, atol=1e-10)
            key = condition+"_"+method
            cases[key] = losses.sum(1)
            def grouped(values):
                return np.mean(np.bincount(groups, weights=values)/np.bincount(groups))
            scores.append(dict(condition=condition, method=method, recordings=n, views=len(groups),
                               lag_mae=grouped(abs(d-correction)), within2=grouped(abs(d-correction)<=2),
                               **real.metrics(losses)))
    for condition in ("aligned", "random"):
        for first, second in (("blind","raw"), ("known","raw"), ("one_step_error","known"),
                              ("blind","known")):
            a, b = (cases[condition+"_"+m] for m in (first, second))
            delta = np.sqrt(weights@a)-np.sqrt(weights@b)
            lo, hi = np.quantile(delta, [.025, .975])
            contrasts.append(dict(condition=condition, first=first, second=second,
                                  delta=np.sqrt(a.mean())-np.sqrt(b.mean()), lo=lo, hi=hi))
    np.savez_compressed(output()/"onhw_cases.npz", **cases)
    csv_file("onhw_scores.csv", scores)
    csv_file("onhw_contrasts.csv", contrasts)
    write_json(output()/"onhw.json", dict(**info, source=manifest["model_sha256"], seed=SEED,
        max_lag=LIMIT, units="Steps on normalized 100-sample axis only. Late pen positive.",
        blind="Camera kernel predicts 13 z-scored pen channels, compare received samples 16:84",
        bootstrap="4000 paired draws by recording. Same perturbation shared by camera views."))
    print(scores, flush=True)


if __name__ == "__main__":
    with threadpool_limits(limits=3):
        main()

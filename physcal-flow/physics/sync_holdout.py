"""Independent shared evaluation cases, including one signed timing error per clip."""
import hashlib
import numpy as np

from eval.review_io import output, write_json
from physics.robustness_holdout import generate, FPS

SEED = 7259103


def main():
    data = generate(n_per_snr=300, seed=SEED)
    delay = np.random.default_rng(SEED + 1).integers(-12, 13, len(data["z_true"]))
    assert len(delay) == 900 and len(np.unique(delay)) == 25
    path = output() / "timing.npz"
    np.savez_compressed(path, delay=delay, **data)
    write_json(output()/"timing.json", dict(
        seed=SEED, delay_seed=SEED+1, fps=FPS, n=len(delay),
        delay_histogram=np.bincount(delay+12).tolist(),
        delay="Uniform integer -12..12 inclusive. Positive means audio late.",
        extra_gaps=int((data["visible"] & ~data["tracked"]).any((1, 2)).sum()),
        sha256=hashlib.sha256(path.read_bytes()).hexdigest()))


if __name__ == "__main__":
    main()

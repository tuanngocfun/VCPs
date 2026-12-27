"""Independent single-SNR holdout for the post-hoc TCN robustness comparison."""
import hashlib

from eval.review_io import output, write_json
import numpy as np
from physics.sim_test_oom_a import generate_sim_test_oom_split

if __name__ == "__main__":
    kw = dict(n_per_snr=500, snrs_db=[10.], seq_len=64, fps=60., occluder_height_mm=85.,
              pen_length_range_mm=(130., 160.), seed=631907)
    data = generate_sim_test_oom_split(**kw)
    data.pop("sample_wavs")
    path = output() / "extra.npz"
    np.savez_compressed(path, **data)
    write_json(output() / "extra.json", dict(**kw, sha256=hashlib.sha256(path.read_bytes()).hexdigest()))

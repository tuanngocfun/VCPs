"""Independent NumPy reference for two rounds of class-constrained MNIST clustering."""

import numpy as np


PIXELS = 28 * 28
DIGITS = 10


def _nearest(images, centers):
    """Maximize 2 x·c − ||c||². The omitted ||x||² is constant within a row.

    Each dot product sums at most 784 products of bytes. Even twice the
    maximum sum is only 101,959,200. All products, partial sums and scores
    are exact integers in float64, regardless of BLAS reduction order.
    NumPy argmax selects the first maximum, including exact ties.
    """
    basis = centers.astype(np.float64)
    norms = (basis * basis).sum(axis=1)
    winners = np.empty(len(images), dtype=np.intp)
    # Bound scratch space to a block of images and its image-by-center scores.
    for start in range(0, len(images), 2048):
        block = slice(start, start + 2048)
        scores = images[block].astype(np.float64) @ basis.T
        scores *= 2
        scores -= norms
        winners[block] = scores.argmax(axis=1)
    return winners


def fit_predict(x, y, tx, k):
    """Fit k templates per digit, then classify tx without its test labels.

    Inputs are uint8 arrays. Each image is one row of 784 pixels. Training
    labels follow image order. The return values are a digit-major array of
    centers, one predicted digit per test image and two assignment summaries.
    In each summary, sizes[d*k+j] counts training rows assigned to template
    j for digit d before updating it. empty_counts[d] counts unused templates.
    """
    x, y, tx = map(np.asarray, (x, y, tx))
    if any(a.dtype != np.uint8 for a in (x, y, tx)):
        raise TypeError("expected uint8 image and label arrays")
    if x.shape[1:] != (PIXELS,) or tx.shape[1:] != (PIXELS,):
        raise ValueError("expected image matrices with 784 columns")
    if y.shape != (len(x),) or np.any(y >= DIGITS):
        raise ValueError("expected one label from 0 to 9 per training image")
    if isinstance(k, bool) or not isinstance(k, (int, np.integer)) or k <= 0:
        raise ValueError("k must be a positive integer")
    k = int(k)
    if np.bincount(y, minlength=DIGITS).min() < k:
        raise ValueError("need at least k training images for every digit")

    # Boolean indexing preserves arrival order, including repeated seeds.
    groups = [x[y == digit] for digit in range(DIGITS)]
    centers = np.vstack([group[:k] for group in groups])
    history = []
    for _ in range(2):
        updated = centers.copy()  # Empty clusters retain their old center.
        sizes, empty_counts = [], []
        for digit, images in enumerate(groups):
            first = digit * k
            assignment = _nearest(images, centers[first:first + k])
            counts = np.bincount(assignment, minlength=k)
            sizes.extend(counts.tolist())
            empty_counts.append(int(np.count_nonzero(counts == 0)))
            for j in np.flatnonzero(counts):
                n = counts[j]
                sums = images[assignment == j].sum(axis=0, dtype=np.int64)
                updated[first + j] = (2 * sums + n) // (2 * n)
        history.append({"empty_counts": empty_counts, "sizes": sizes})
        centers = updated

    predictions = (_nearest(tx, centers) // k).astype(np.uint8)
    return centers, predictions, history


def _self_test():
    # Interleave digits. Within each digit the first two seeds are identical.
    # The first update rounds 4.5 up to 5 and keeps the unused seed at 4.
    # The second assignment therefore splits the group evenly.
    labels = np.tile(np.arange(DIGITS, dtype=np.uint8), 4)
    images = np.zeros((len(labels), PIXELS), dtype=np.uint8)
    images[:, 0] = 20 * labels
    images[:, 1] = np.repeat([4, 4, 5, 5], DIGITS)
    test = np.zeros((5, PIXELS), dtype=np.uint8)
    test[:, 0] = [0, 10, 11, 30, 180]  # 10 and 30 tie adjacent digits.
    test[:, 1] = 4
    centers, predicted, history = fit_predict(images, labels, test, 2)
    expected = np.repeat(images[:DIGITS], 2, axis=0)
    expected[::2, 1] = 5
    np.testing.assert_array_equal(centers, expected)
    np.testing.assert_array_equal(predicted, [0, 0, 1, 1, 9])
    if history != [{"empty_counts": [1] * DIGITS, "sizes": [4, 0] * DIGITS},
                   {"empty_counts": [0] * DIGITS, "sizes": [2, 2] * DIGITS}]:
        raise AssertionError(f"unexpected assignments {history}")


if __name__ == "__main__":
    _self_test()
    print("Reference passed ties, empty clusters and half-up rounding")

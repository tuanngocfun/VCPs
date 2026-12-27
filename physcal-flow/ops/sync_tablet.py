"""Build native, nonoverlapping tablet windows from the pinned UCI 395 archive.

No archive, filenames, absolute timestamps or raw pressures are saved. Use
cluster_id for splits and inference because some files share entire segments.
Only xy and time_ms are model inputs. Contact is a pressure-derived target.
"""

from collections import Counter
from hashlib import sha256
import io
import urllib.request
import zipfile

import numpy as np

from eval.review_io import output, write_json


URL = "https://archive.ics.uci.edu/static/public/395/parkinson+disease+spiral+drawings+using+digitized+graphics+tablet.zip"
SIZE = 3641631
SHA256 = "4181243d64c29382a0035a9bca3ebcf446079b65c70a0b343fe7975372dc92e6"
LENGTH = 128
MAX_GAP_MS = 40


def _records(raw):
    if len(raw) != SIZE or sha256(raw).hexdigest() != SHA256:
        raise ValueError("UCI 395 archive size or hash mismatch")
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        files = [f for f in archive.infolist()
                 if f.filename.count("/") == 2 and f.filename.endswith(".txt")]
        if len(files) != 77:
            raise ValueError("Unexpected number of tablet traces")
        # Sequential file numbers in archive order would encode folder labels.
        traces = [archive.read(f) for f in files]
    hashes = [sha256(t).digest() for t in traces]
    if len(set(hashes)) != len(hashes):
        raise ValueError("Duplicate whole trace")
    for _, trace in sorted(zip(hashes, traces)):
        rows = np.loadtxt(io.BytesIO(trace), dtype=np.int64, delimiter=";", ndmin=2)
        if (rows.shape[1] != 7 or not np.isin(rows[:, 6], [0, 1, 2]).all()
                or np.any((rows[:, 3] < 0) | (rows[:, 3] > 1023))):
            raise ValueError("Invalid tablet schema, task or pressure")
        yield rows


def _windows(records):
    # Group transitive links even if a file shares different tasks with two peers.
    groups, chunks, retained = [], [], {}
    copies = Counter()
    raw_rows = n_segments = n_duplicate = duplicate_rows = 0
    for writer, rows in enumerate(records):
        groups.append(writer)
        raw_rows += len(rows)
        dt = np.diff(rows[:, 5])
        cuts = (dt <= 0) | (dt > MAX_GAP_MS) | (np.diff(rows[:, 6]) != 0)
        for seg in np.split(rows, np.flatnonzero(cuts) + 1):
            n_segments += 1
            count = len(seg) // LENGTH
            if not count:
                continue
            # Compare all seven columns including absolute times and the tail.
            # Never remove constant XY simply for being constant.
            signature = sha256(seg.tobytes()).digest()
            copies[signature] += 1
            if signature in retained:
                other = retained[signature][0]
                old, new = groups[writer], groups[other]
                groups = [new if g == old else g for g in groups]
                n_duplicate += 1
                duplicate_rows += len(seg)
                continue
            session = len(retained)
            retained[signature] = (writer, int(seg[0, 6]), len(seg),
                                   len(np.unique(seg[:, :2], axis=0)))
            a = seg[:count * LENGTH].reshape(count, LENGTH, 7)
            chunks.append(dict(
                xy=a[:, :, :2].astype(np.float32),
                contact=a[:, :, 3] > 0,
                time_ms=(a[:, :, 5] - a[:, :1, 5]).astype(np.int32),
                writer_id=np.full(count, writer, dtype=np.int32),
                session_id=np.full(count, session, dtype=np.int32),
                task_id=a[:, 0, 6].astype(np.int32),
            ))
    if not chunks:
        raise ValueError("No continuous tablet windows")
    ds = {k: np.concatenate([chunk[k] for chunk in chunks]) for k in chunks[0]}
    group_ids = np.asarray(groups)[ds["writer_id"]]
    ds["cluster_id"] = np.unique(group_ids, return_inverse=True)[1].astype(np.int32)
    # Fail closed if a future parser change leaves exact shared XY across folds.
    owners = {}
    for xy, cluster in zip(ds["xy"], ds["cluster_id"]):
        if owners.setdefault(xy.tobytes(), cluster) != cluster:
            raise ValueError("Identical XY window crosses tablet clusters")
    counts = dict(
        source_files=len(groups), source_samples=raw_rows, source_segments=n_segments,
        repeated_segments_removed=n_duplicate, repeated_segment_samples_removed=duplicate_rows,
        short_segment_and_tail_samples=raw_rows - duplicate_rows - len(ds["xy"]) * LENGTH,
        shared_segments=[
            dict(task=retained[key][1], length=retained[key][2],
                 distinct_xy=retained[key][3], copies=n)
            for key, n in copies.items() if n > 1
        ],
    )
    return ds, counts


def _summary(ds, select):
    contact = ds["contact"][select]
    moved = np.diff(ds["xy"][select], axis=1).any(axis=(1, 2))
    return dict(
        windows=len(contact), files=len(np.unique(ds["writer_id"][select])),
        clusters=len(np.unique(ds["cluster_id"][select])),
        segments=len(np.unique(ds["session_id"][select])),
        positive_pressure_frames=int(contact.sum()), contact_fraction=float(contact.mean()),
        mixed_windows=int((contact.any(axis=1) & ~contact.all(axis=1)).sum()),
        within_window_transitions=int(np.diff(contact, axis=1).sum()),
        constant_xy_windows=int((~moved).sum()),
    )


def main():
    with urllib.request.urlopen(URL, timeout=90) as response:
        raw = response.read(SIZE + 1)
    ds, counts = _windows(_records(raw))
    summary = _summary(ds, slice(None))
    if (summary["files"], summary["clusters"], summary["windows"]) != (77, 69, 3854):
        raise ValueError(f"Tablet integrity check failed {summary}")
    path = output() / "tablet.npz"
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(path, **ds)
    write_json(path.with_suffix(".json"), dict(
        source="Isenkul, M., Sakar, B., & PhD., P. (2013). UCI dataset 395.",
        doi="https://doi.org/10.24432/C5Q01S", url=URL, archive_sha256=SHA256,
        license="https://creativecommons.org/licenses/by/4.0/",
        sha256=sha256(path.read_bytes()).hexdigest(),
        shapes={k: list(v.shape) for k, v in ds.items()}, counts=counts, overall=summary,
        by_task={str(t): _summary(ds, ds["task_id"] == t) for t in range(3)},
        window_samples=LENGTH, max_gap_ms=MAX_GAP_MS,
        method="Split at task changes, clock reversals, ties or long gaps. Keep each complete "
               "segment of at least 128 rows once, then cut nonoverlapping windows and drop tails.",
        xy="Native coordinate units with no verified physical conversion.",
        time_ms="Recorded system time relative to each window start in milliseconds.",
        time_schema_reference="https://archive.ics.uci.edu/dataset/358",
        contact="Positive pressure proxy only. Tasks 0 and 1 have no negative frames.",
        writer_id="Pseudonymous source file. UCI documents 77 people but no independent identity crosswalk.",
        cluster_id="Use for splitting and resampling. Files linked by exact shared segments stay together.",
        session_id="Contiguous retained segment. No separate visit metadata.",
    ))
    print(summary)


if __name__ == "__main__":
    main()

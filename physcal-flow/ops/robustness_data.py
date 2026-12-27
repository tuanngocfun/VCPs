"""Read numeric buffers from pinned OnHW files, without unpickling or extracting ZIP members."""
from collections import Counter
import hashlib
from pathlib import Path
import pickletools
import urllib.request
from zipfile import ZipFile

import numpy as np
from eval.review_io import output, write_json

SOURCES = {
    "uji": ("https://archive.ics.uci.edu/static/public/160/uji+pen+characters.zip",
            "06e484103d21ead80ec7675059d3ffe66f39f51bfcb9c77a00fbbfb1c85546dc"),
    "onhw": ("https://huggingface.co/datasets/FelixOtt/OnHW_datasets/resolve/main/WACV2022_suppl_mat.zip",
             "f43eac0a91fa81fd0a5abb84a32047aacf4dde3b86d853aec7a29f29327bd31d"),
}


def archive(folder, key):
    url, digest = SOURCES[key]
    path = folder / (key + ".zip")
    if not path.exists():
        with urllib.request.urlopen(url, timeout=90) as conn:
            body = conn.read(32_000_000)
        if hashlib.sha256(body).hexdigest() != digest:
            raise ValueError("The public file has changed. Recheck the dataset before using it.")
        path.write_bytes(body)
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Archive mismatch for {key}")
    return path


def numeric_buffers(f, width, dtype="<f8"):
    # Pinned Python protocol 3 files store arrays as raw contiguous numeric buffers.
    # Do not execute any operations from the archive.
    arrays = []
    order = None
    for op, value, _ in pickletools.genops(f):
        if op.name in {"NEWFALSE", "NEWTRUE"}:
            order = "F" if op.name == "NEWTRUE" else "C"
        if op.name in {"BINBYTES", "SHORT_BINBYTES"} and len(value) > 1:
            if order is None:
                raise ValueError("Unexpected OnHW buffer format")
            values = np.frombuffer(value, dtype=dtype)
            arrays.append(values.reshape(-1, width, order=order))
            order = None
    return arrays


def read_split(zip_file, split):
    def read(key, width, dtype="<f8"):
        path = f"WACV2022_suppl_mat/dataset/all_{key}.pkl"
        with zip_file.open(path) as f:
            return numeric_buffers(f, width, dtype)
    x = read("x_dat_"+split, 40)
    y = np.stack(read("y_dat_"+split, 2))
    imu = read("x_dat_"+split+"_imu", 13)
    labels = read(split+"_gt", 1, "<i8")[0].ravel()
    assert len(x) == len(y) == len(imu) == len(labels)
    assert y.shape[1:] == (100, 2)
    return x, imu, y, labels


def normalized_time(x, length=100):
    src = np.linspace(0, 1, len(x))
    dst = np.linspace(0, 1, length)
    return np.column_stack([np.interp(dst, src, col) for col in x.T])


def main():
    folder = output()
    paths = {k: archive(folder, k) for k in SOURCES}
    info = {"sources": SOURCES}
    ids = {}
    with ZipFile(paths["onhw"]) as zf:
        for split in ("train", "val"):
            x, imu, y, labels = read_split(zf, split)
            arrays = dict(camera=np.stack([normalized_time(arr) for arr in x]),
                          imu=np.stack([normalized_time(arr) for arr in imu]), target=y)
            arrays.update(camera_length=np.array(list(map(len, x))), imu_length=np.array(list(map(len, imu))))
            print(split, x[0][:2, :8], y[0][:3], labels[:10])
            for k,v in arrays.items():
                print(k,v.shape,np.nanpercentile(v,[0,1,50,99,100]),"nonfinite",int((~np.isfinite(v)).sum()))
            ids[split] = {}
            counts = {}
            for k in ("camera", "imu", "target"):
                uid = np.array([hashlib.sha256(v.tobytes()).hexdigest() for v in arrays[k]])
                ids[split][k] = uid
                counts[k] = dict(Counter(Counter(uid).values()))
            info[split] = dict(n=len(labels), duplicate_histograms=counts, labels=len(set(labels)))
            np.savez_compressed(folder / f"real_{split}.npz", **arrays, labels=labels,
                                **{k+"_id": u for k,u in ids[split].items()})
    info["shared_exact_sequences"] = {k:len(set(ids["train"][k]) & set(ids["val"][k])) for k in ids["train"]}
    print(info)
    write_json(folder / "sources.json", info)


if __name__ == "__main__":
    main()

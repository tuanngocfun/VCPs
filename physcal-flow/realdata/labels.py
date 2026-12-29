"""Make a new labeled copy. Check the old raw manifest and archive the prior SHA list."""
import argparse
import csv
from pathlib import Path
import shutil
import tempfile

if __package__:
    from . import validate_session as qa, provenance
else:
    import validate_session as qa, provenance


def finalize(source, destination, original):
    """Leave the original recording and edits untouched. Publish only a complete new tree."""
    if destination.exists() or destination.is_symlink() or destination.resolve().is_relative_to(source.resolve()):
        raise ValueError("Use a new directory outside the original session")
    if any(p.is_symlink() for p in source.rglob("*")):
        raise ValueError("Copy the session locally without symbolic links")
    with tempfile.TemporaryDirectory(dir=destination.parent) as root:
        package = Path(root)/"package"
        package.mkdir(mode=0o700)
        out = package/source.name
        shutil.copytree(source,out)
        provenance.verify(out, original)
        if (out/"SHA256SUMS").read_bytes() != (original/"SHA256SUMS").read_bytes():
            raise ValueError("The edited copy must retain its recording-day manifest")
        (out/"SHA256SUMS").rename(package/"SHA256SUMS.v1")
        files = sorted(p for p in out.rglob("*") if p.is_file() and
                       p.name not in ("RAW_SHA256SUMS","qa.json"))
        with (out/"SHA256SUMS").open("x") as f:
            for p in files:
                f.write(f"{qa.digest(p)}  {p.relative_to(out).as_posix()}\n")
        report = qa.Report(out.name)
        qa.check_sums(out,report)
        if report.failed or report.open:
            raise ValueError("Original raw checksums no longer match")
        package.rename(destination)
    return destination/source.name


def start_labels(frames,tracks,output):
    """Make a separate labeling template. Never mark any row as human-checked."""
    fields = [f"m{j}_{k}" for j in (1,2,3) for k in ("u","v","vis")]
    with frames.open(newline="") as src, tracks.open(newline="") as raw:
        reader = csv.DictReader(src)
        keys = reader.fieldnames
        rows = []
        for template, observation in zip(reader, csv.DictReader(raw), strict=True):
            if any(template[k] != observation[k] for k in ("frame","pts_ns")):
                raise ValueError("Timeline mismatch")
            if template["checked"] != "0" or any(template[k] for k in keys[3:]):
                raise ValueError("Only blank recording-day templates can be initialized")
            template.update({k:observation[k] for k in fields})
            template["tip_vis"] = "0"
            rows.append(template)
    if not rows:
        raise ValueError("Empty templates")
    with output.open("x",newline="") as f:
        w = csv.DictWriter(f,fieldnames=keys)
        w.writeheader()
        w.writerows(rows)


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest="action",required=True)
    a=sub.add_parser("start")
    for name in ("frames","tracks","output"):
        a.add_argument(name,type=Path)
    b=sub.add_parser("finalize")
    for name in ("session","destination"):
        b.add_argument(name,type=Path)
    b.add_argument("--original", type=Path, required=True)
    args=p.parse_args()
    if args.action=="start":
        start_labels(args.frames,args.tracks,args.output)
    else:
        print(finalize(args.session,args.destination,args.original))

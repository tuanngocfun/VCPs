"""Compare label edits with the independently retained recording-day export."""
import csv
import hashlib
import json
from pathlib import Path


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _columns(path, fields):
    with path.open(newline="") as stream:
        rows = csv.DictReader(stream)
        if not set(fields).issubset(rows.fieldnames or ()) or len(set(rows.fieldnames)) != len(rows.fieldnames):
            raise ValueError(f"Invalid columns in {path.name}")
        return [tuple(r[k] for k in fields) for r in rows]


def verify(edited, original):
    """Allow label fields and new review files only. Never trust a replacement manifest."""
    if original is None:
        raise ValueError("Supply the separate recording-day export")
    original, edited = Path(original), Path(edited)
    if original.resolve() == edited.resolve() or any(
        root.is_symlink() or any(p.is_symlink() for p in root.rglob("*"))
        for root in (original, edited)
    ):
        raise ValueError("Use two independent local directories without symbolic links")
    manifest = original / "SHA256SUMS"
    listed = {name: h for h, name in (line.split("  ", 1) for line in manifest.read_text().splitlines())}
    skip = {"RAW_SHA256SUMS", "SHA256SUMS", "qa.json"}
    files = {p.relative_to(original).as_posix() for p in original.rglob("*")
             if p.is_file() and p.name not in skip}
    if "session.json" not in files or files != set(listed):
        raise ValueError("Incomplete recording-day export")
    if (original/"RAW_SHA256SUMS").read_bytes() != (edited/"RAW_SHA256SUMS").read_bytes():
        raise ValueError("Changed raw manifest")
    for name, expected in listed.items():
        src, dst = original/name, edited/name
        if digest(src) != expected:
            raise ValueError(f"Recording-day file changed: {name}")
        fields = {"frames.csv": ("frame", "pts_ns"),
                  "items.csv": ("item_id", "pair_id", "kind", "prompt_text", "start_ns", "end_ns")}.get(src.name)
        same = _columns(src, fields) == _columns(dst, fields) if fields else digest(dst) == expected
        if not same:
            raise ValueError(f"Acquisition data changed: {name}")
    if {p.name for p in original.glob("T*") if p.is_dir()} != {p.name for p in edited.glob("T*") if p.is_dir()}:
        raise ValueError("Changed take list")


def authorize(edited, original, permission):
    """Check the operator-maintained current decision outside both trees. Never upload."""
    if original is None or permission is None:
        raise PermissionError("Original export and current permission record required")
    if any(permission.resolve().is_relative_to(p.resolve()) for p in (original, edited)):
        raise PermissionError("Keep permission records separate from session copies")
    verify(edited, original)
    meta = json.loads((original/"session.json").read_text())
    current = json.loads(permission.read_text())
    if not (meta["stage"] in ("pilot", "main") and
            all(meta["consent"].get(k) is True and current.get(k) is True
                for k in ("research_use", "external_ai_upload")) and
            current.get("withdrawn") is False and
            current.get("original_sha256") == digest(original/"SHA256SUMS") and
            isinstance(current.get("service"), str) and current["service"].strip()):
        raise PermissionError("Current, session-specific permission for a named service required")

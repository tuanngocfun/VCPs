"""Render the offline rehearsal with inline hashes and no network dependencies."""
from pathlib import Path
import base64
import hashlib

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "Threadkeeper-ABC.html"


def digest(source):
    return "'sha256-" + base64.b64encode(hashlib.sha256(source.encode()).digest()).decode() + "'"


def build():
    page = (ROOT / "template.html").read_text(encoding="utf-8")
    for name, token, body in [("study.css", "__CSS__", "__STYLE__"), ("study.js", "__JS__", "__SCRIPT__")]:
        source = (ROOT / name).read_text(encoding="utf-8")
        assert page.count(token) == page.count(body) == 1
        page = page.replace(token, digest(source)).replace(body, source)
    return page


if __name__ == "__main__":
    OUTPUT.write_text(build(), encoding="utf-8", newline="\n")

"""Create a single offline demo with an exact allowlist for the inline scripts."""

import base64
import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "Threadkeeper.html"


def integrity(body):
    digest = hashlib.sha256(body.encode()).digest()
    return "'sha256-" + base64.b64encode(digest).decode() + "'"


def build():
    page = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "style.css").read_text(encoding="utf-8")
    page = page.replace('<link rel="stylesheet" href="style.css">', f"<style>{css}</style>")
    page = page.replace("style-src 'self'", "style-src " + integrity(css))
    scripts = []
    for script in ("cue.js", "trial.js", "app.js"):
        tag = f'<script defer src="{script}"></script>'
        if tag not in page:
            raise ValueError(f"Missing reference to {script}")
        page = page.replace("  " + tag + "\n", "")
        scripts.append((ROOT / script).read_text(encoding="utf-8"))
    page = page.replace("script-src 'self'", "script-src " + " ".join(map(integrity, scripts)))
    inline = "".join(f"<script>{body}</script>\n" for body in scripts)
    return page.replace("</body>", inline + "</body>")


if __name__ == "__main__":
    OUTPUT.write_text(build(), encoding="utf-8", newline="\n")

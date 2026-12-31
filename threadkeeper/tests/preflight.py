"""Release checks for the local-only browser pages. No third-party modules."""

from html.parser import HTMLParser
from pathlib import Path
import re
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import pack  # noqa: E402


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.assets, self.ids, self.labels, self.styles, self.scripts = [], [], [], [], []
        self.policy = ""
        self.active = None
        self.feed(path.read_text(encoding="utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "label":
            self.labels.append(attrs.get("for"))
        if tag == "meta" and attrs.get("http-equiv") == "Content-Security-Policy":
            self.policy = attrs["content"]
        for name in ("src", "href"):
            if name in attrs and attrs[name] != "data:,":
                self.assets.append(attrs[name])
        if tag in ("script", "style") and "src" not in attrs:
            self.active = self.scripts if tag == "script" else self.styles

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.active = None

    def handle_data(self, data):
        if self.active is not None:
            self.active.append(data)


class Preflight(unittest.TestCase):
    def test_entrypoints_are_self_contained(self):
        expected = {
            "index.html": ["style.css", "cue.js", "trial.js", "app.js"],
            "pilot/desk.html": ["../style.css", "../cue.js", "../trial.js", "desk.js"],
            "Threadkeeper.html": [],
        }
        for name, assets in expected.items():
            with self.subTest(page=name):
                page = Page(ROOT / name)
                self.assertEqual(len(page.ids), len(set(page.ids)))
                self.assertTrue(set(page.labels) <= set(page.ids))
                self.assertEqual(page.assets, assets)
                for ref in assets:
                    asset = ((ROOT / name).parent / ref).resolve()
                    self.assertTrue(asset.is_relative_to(ROOT) and asset.is_file())
                for directive in ("default-src 'none'", "connect-src 'none'",
                                  "form-action 'none'", "base-uri 'none'"):
                    self.assertIn(directive, page.policy.split("; "))
                self.assertNotIn("unsafe-inline", page.policy)

    def test_portable_file_has_exact_integrity_entries(self):
        self.assertEqual(pack.OUTPUT.read_bytes(), pack.build().encode("utf-8"))
        page = Page(pack.OUTPUT)
        self.assertEqual(len(page.scripts), 3)
        self.assertEqual(len(page.styles), 1)
        self.assertCountEqual(re.findall(r"'sha256-[^']+'", page.policy),
                              [pack.integrity(body) for body in page.scripts + page.styles])

    def test_local_only_product_contract(self):
        # Regression guard for product changes, not a substitute for browser tests.
        for name in ["app.js", "cue.js", "trial.js", "pilot/desk.js"]:
            source = (ROOT / name).read_text(encoding="utf-8")
            for feature in ("fetch(", "XMLHttpRequest", "WebSocket", "sendBeacon",
                            "localStorage", "sessionStorage", "indexedDB", "document.cookie",
                            "getUserMedia", "SpeechRecognition", ".innerHTML", "eval("):
                self.assertNotIn(feature, source, name)

    def test_no_private_workspace_material(self):
        for name in ["index.html", "Threadkeeper.html", "README.md", "PILOT.md",
                     "CHECKS.md", "pilot/desk.html"]:
            source = (ROOT / name).read_text(encoding="utf-8")
            self.assertNotIn(str(Path.home()) + "/", source)
            self.assertNotIn(str(ROOT), source)


if __name__ == "__main__":
    unittest.main(verbosity=2)

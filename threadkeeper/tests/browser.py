"""Drive the offline files using the same controls as a first-time visitor."""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import pack  # noqa: E402

FIELDS = {"arm", "outcome", "sourceWords", "shownWords", "choices", "correct",
          "pauseMs", "responseMs"}


class Browser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.driver = sync_playwright().start()
        cls.browser = cls.driver.chromium.launch(args=["--disable-gpu"])
        print("Browser version", cls.browser.version, flush=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.driver.stop()

    def setUp(self):
        self.context = self.browser.new_context(offline=True, viewport={"width": 1280, "height": 900})
        self.errors, self.requests = [], []
        self.context.on("request", lambda req: self.requests.append(req.url))
        self.page = self.context.new_page()
        self.page.set_default_timeout(3000)
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("console", lambda msg: self.errors.append(msg.text) if msg.type == "error" else None)
        self.loc = self.page.locator
        self.open("index.html")

    def open(self, name):
        self.page.goto((ROOT / name).as_uri())
        self.loc("#source").wait_for()

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [])
        allowed = {(ROOT / f).as_uri() for f in [
            "index.html", "style.css", "cue.js", "trial.js", "app.js", "Threadkeeper.html", "pilot/desk.html", "pilot/desk.js"
        ]}
        self.assertEqual(set(self.requests) - allowed, set())

    def photo(self, name):
        if directory := os.environ.get("THREADKEEPER_CAPTURE"):
            self.page.screenshot(path=Path(directory) / (name + ".png"), full_page=True)

    def button(self, name):
        return self.page.get_by_role("button", name=name, exact=True)

    def start(self, text):
        self.loc("#source").fill(text)
        self.loc("#pause").click()
        self.assertNotIn(text, self.loc('#stage').text_content())
        self.assertEqual(self.loc("textarea").count(), 0)

    def interrupt(self):
        for i in range(3):
            pair = self.loc(".choices button")
            values = list(map(int, pair.all_text_contents()))
            self.assertEqual(len(set(values)), 2)
            self.assertIn(str(i + 1) + " of 3", self.loc("#pairNumber").text_content())
            pair.nth(values.index(max(values))).click()
        self.assertEqual(self.loc("#cue").count(), 0)
        self.loc("#resume").click()

    def save(self):
        with tempfile.TemporaryDirectory() as tmp, self.page.expect_download() as pending:
            self.button("Save metrics").click()
            path = Path(tmp) / "metrics.json"
            pending.value.save_as(path)
            data = json.loads(path.read_text())
            self.assertEqual(set(data), {"version", "rounds"})
            self.assertEqual(data["version"], 1)
            for row in data["rounds"]:
                self.assertEqual(set(row), FIELDS)
                self.assertGreaterEqual(row["responseMs"], 0)
            return data["rounds"]

    def test_quick_demo_and_download(self):
        self.photo("desktop")
        self.assertIn("Desk demo only", self.loc(".footnote").inner_text())
        phrase = "Tôi muốn thử một cách mới. Mình không mở cánh cửa này nhé"
        self.start(phrase)
        self.interrupt()
        self.assertEqual(self.loc("#cue").text_content(), "không mở cánh cửa này nhé")
        self.assertTrue(self.loc("#check").is_disabled())
        self.loc("#answer").fill("   ")
        self.assertTrue(self.loc("#check").is_disabled())
        self.loc("#answer").fill("vì trời sắp mưa")
        self.assertFalse(self.loc("#lost").is_visible())
        self.loc("#check").click()
        self.assertEqual(self.loc("#original").text_content(), phrase)
        self.assertEqual(self.loc("#response").text_content(), "vì trời sắp mưa")
        self.button("Same point").click()
        self.assertNotIn(phrase, self.page.content())
        row, = self.save()
        self.assertEqual(row["shownWords"], 6)
        self.assertEqual(row["correct"], 3)
        self.assertEqual(row["outcome"], "same")
        self.assertNotIn("mưa", str(row))
        self.button("Compare 3 cues").click()
        self.assertIn("Round 1", self.loc("#round").text_content())

    def test_shuffled_comparison_as_a_new_visitor(self):
        self.button("Compare 3 cues").click()
        examples, seen = set(), []
        for i in range(3):
            source = self.loc("#source").input_value()
            examples.add(source)
            self.start(source)
            self.assertFalse(self.loc("#skip").is_visible())
            self.interrupt()
            quote = self.loc("#cue").text_content()
            arm = self.loc("#arm").text_content()
            if arm.startswith("Short quote"):
                self.assertIn(quote, source)
                self.assertTrue(0 < len(quote.split()) <= 6)
                seen.append("excerpt")
            elif arm.startswith("Full text"):
                self.assertEqual(quote, source)
                seen.append("full")
            else:
                self.assertEqual(arm, "No cue")
                self.assertNotIn(source, self.page.content())
                seen.append("none")
            if i == 1:
                self.button("I lost it").click()
            else:
                self.loc("#answer").fill("A different continuation")
                self.loc("#check").click()
                self.button("Different point" if i == 0 else "Unsure").click()
        self.assertEqual(len(examples), 3)
        self.assertEqual(set(seen), {"excerpt", "none", "full"})
        self.assertEqual(self.loc("tbody tr").count(), 3)
        rows = self.save()
        self.assertEqual([r["arm"] for r in rows], seen)
        self.assertEqual([r["outcome"] for r in rows], ["different", "lost", "unsure"])
        self.assertEqual([r["choices"] for r in rows], [3, 3, 3])
        self.button("New demo").click()
        self.assertEqual(self.loc("tbody").count(), 0)

    def test_keyboard_and_help(self):
        self.button("How it works").focus()
        press = self.page.keyboard.press
        press("Enter")
        self.assertTrue(self.loc("dialog").is_visible())
        press("Escape")
        self.assertFalse(self.loc("dialog").is_visible())
        self.loc("#pause").focus()
        press("Enter")
        press("Tab")
        self.assertTrue(self.loc(".choices button").first.evaluate("b => b === document.activeElement"))
        press("Enter")
        press("Enter")
        press("Enter")
        self.assertTrue(self.loc("#resume").evaluate("b => b === document.activeElement"))
        press("Enter")
        press("Tab")
        self.assertTrue(self.loc("#answer").evaluate("b => b === document.activeElement"))
        self.page.keyboard.type("My intended ending")
        press("Tab")
        press("Enter")
        press("Tab")
        press("Enter")
        self.assertIn("Same point", self.loc("tbody").inner_text())

    def test_erasure_across_steps_and_reload(self):
        secret = "This temporary note belongs only to this tab"
        for state in ("editor", "pause", "continue", "review", "results"):
            self.loc("#source").fill(secret)
            if state != "editor":
                self.start(secret)
            if state in ("continue", "review", "results"):
                self.button("Skip numbers").click()
                self.loc("#resume").click()
            if state in ("review", "results"):
                self.loc("#answer").fill(secret)
                self.loc("#check").click()
            if state == "results":
                self.button("Unsure").click()
            self.button("Erase session").click()
            self.assertNotIn(secret, self.page.content())
            self.assertNotEqual(secret, self.loc("#source").input_value())
            self.assertEqual(self.loc("#download").count(), 0)
        self.start(secret)
        self.page.reload()
        self.assertNotEqual(secret, self.loc("#source").input_value())
        self.assertEqual(self.page.evaluate("[localStorage.length,sessionStorage.length]"), [0, 0])
        self.assertEqual(self.context.cookies(), [])

    def test_edit_validation_and_plain_text(self):
        before = self.loc("#source").input_value()
        self.button("Another example").click()
        self.assertNotEqual(before, self.loc("#source").input_value())
        self.button("Use my words").click()
        self.assertTrue(self.loc("#pause").is_disabled())
        self.button("Restore example").click()
        self.assertTrue(self.loc("#pause").is_enabled())
        for blank in (" ", "um…", " ... "):
            self.loc("#source").fill(blank)
            self.assertTrue(self.loc("#pause").is_disabled())
        sample = "I wrote <b>book</b> & tea"
        self.loc("#source").fill(sample)
        self.button("Compare 3 cues").click()
        self.assertEqual(self.loc("#source").input_value(), sample)
        self.button("Quick demo").click()
        self.start(sample)
        self.button("Skip numbers").click()
        self.loc("#resume").click()
        self.assertEqual(self.loc("#cue").text_content(), sample)
        self.assertEqual(self.loc("#cue *").count(), 0)
        self.button("I lost it").click()
        self.assertEqual(self.save()[0]["choices"], 0)

    def test_small_screens_long_text_and_comparison(self):
        def fits():
            self.assertTrue(self.page.evaluate(
                "document.documentElement.scrollWidth <= innerWidth"
            ), self.page.viewport_size)
        for width in [320, 390, 768, 1024]:
            self.page.set_viewport_size({"width": width, "height": 820})
            fits()
            if width == 390:
                self.photo("phone")
            self.button("Compare 3 cues").click()
            for _ in range(3):
                self.start("長" * 800)
                if width <= 760:
                    label = self.loc("li[aria-current]").evaluate(
                        "el => getComputedStyle(el, '::before').content"
                    )
                    self.assertIn("2", label)
                fits()
                self.interrupt()
                fits()
                self.loc("#answer").fill("x" * 800)
                self.loc("#check").click()
                fits()
                self.button("Same point").click()
            fits()
            self.button("New demo").click()

    def test_facilitated_desk_timing_and_arms(self):
        self.page.clock.install()
        self.page.goto((ROOT / "pilot/desk.html").as_uri())
        draft = "Our campus library is empty after six. What if every book came with a packet of seeds? My idea for the seed exchange is"
        for arm in ("None", "Excerpt", "Full"):
            self.button(arm).click()
            self.loc("#writing").fill("too short")
            self.assertTrue(self.loc("#break").is_disabled())
            self.loc("#writing").fill("word " * 41)
            self.assertTrue(self.loc("#break").is_disabled())
            self.loc("#writing").fill(draft)
            self.loc("#break").click()
            self.assertFalse(self.loc("#reveal").is_visible())
            self.assertEqual(self.loc("#writing").input_value(), "")
            self.page.clock.fast_forward(50000)
            self.assertFalse(self.loc("#reveal").is_visible())
            self.page.clock.fast_forward(10300)
            self.assertTrue(self.loc("#reveal").is_visible())
            self.assertEqual(self.loc("#cue").inner_text(), "")
            self.page.clock.fast_forward(2000)
            self.button("Continue").click()
            expected = {"None": "Continue from memory.", "Full": draft,
                        "Excerpt": "idea for the seed exchange is"}
            self.assertEqual(self.loc("#cue").inner_text(), expected[arm])
            if arm == "None":
                self.page.clock.fast_forward(14000)
            self.button("Clause complete").click()
            timing = self.loc("#time").inner_text()
            self.assertGreaterEqual(int(timing.split()[0]), 2000)
            self.assertIn("Late" if arm == "None" else "Within 15 seconds", timing)
            self.assertNotIn(draft, self.page.content())
            self.button("Erase trial").click()
            self.assertEqual(self.loc("#counts").inner_text(), "")
        self.button("Full").click()
        self.loc("#writing").fill(draft)
        self.loc("#break").click()
        self.page.clock.fast_forward(61000)
        self.button("No response").click()
        self.assertIn("Shown 0", self.loc("#counts").inner_text())
        self.assertIn("Screen declined", self.loc("#time").inner_text())

    def test_desk_timeout_preserves_actual_exposure(self):
        self.page.clock.install()
        self.page.goto((ROOT / "pilot/desk.html").as_uri())
        for reveal in (True, False):
            self.button("Excerpt").click()
            self.loc("#writing").fill("example " * 24)
            self.loc("#break").click()
            self.page.clock.fast_forward(61000)
            if reveal:
                self.button("Continue").click()
            self.page.clock.fast_forward(30100)
            self.assertIn("Time limit reached", self.loc("#time").inner_text())
            self.assertIn("Shown " + ("6" if reveal else "0"), self.loc("#counts").inner_text())
            self.assertEqual(self.loc("#cue").text_content(), "")
            self.button("Erase trial").click()

    def test_portable_copy_matches_source_and_runs_offline(self):
        self.assertEqual(pack.OUTPUT.read_text(encoding="utf-8"), pack.build())
        self.requests.clear()
        self.open("Threadkeeper.html")
        self.start(self.loc("#source").input_value())
        self.interrupt()
        self.photo("cue")
        self.assertEqual(self.loc("#cue").inner_text(), "idea for the seed exchange is")
        self.loc("#answer").fill("to return seeds from the harvest with the next book.")
        self.loc("#check").click()
        self.button("Same point").click()
        self.assertEqual(self.save()[0]["arm"], "excerpt")
        self.assertEqual(self.requests, [pack.OUTPUT.as_uri()])


if __name__ == "__main__":
    unittest.main(verbosity=2)

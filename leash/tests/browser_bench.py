"""Exercise both archives offline and compare displayed rounds with the raw CSV."""
import csv
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


def exercise(page, folder):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto((folder / "benchmarks.html").as_uri())
    assert not page.evaluate("navigator.onLine")
    key = "centroid/train-test"
    button = page.locator(f'#rows button[data-key="{key}"]')
    for host in ("local", "hosted"):
        page.locator("#host").select_option(host)
        assert page.locator("#rows > tr").count() == 20
        root = Path("evidence/simd") / host
        page.locator("#peer").select_option("before")
        button.click()
        with (root / "paired" / "trials.csv").open() as f:
            paired = [r for r in csv.DictReader(f) if r["case"] == key]
        for i, lang in enumerate(("before", "after")):
            values = [f'{int(r["wall_ns"])/1e6:,.3f}' for r in paired if r["language"] == lang]
            assert page.locator(".raw tbody tr").nth(i).locator("td").all_text_contents()[1:] == values
        with (root.parent / "controls.csv").open() as f:
            controls = [r for r in csv.DictReader(f) if r["host"] == host and r["case"] == key]
        assert len(controls) == 4
        assert page.locator(".variant b").all_text_contents() == [
            f'{float(r["median_ms"]):,.3f} ms' for r in controls]
        if host == "local":
            page.screenshot(path=folder / "speedup.png", full_page=True)
        button.click()
        with (root / "trials.csv").open() as f:
            trials = [r for r in csv.DictReader(f) if r["case"] == key]
        with (root.parent / "metrics.csv").open() as f:
            records = [r for r in csv.DictReader(f) if r["host"] == host]
        for peer in ("rust", "lua", "c"):
            page.locator("#peer").select_option(peer)
            count = sum(r["language"] == peer and r["leash_decision"] == "faster" for r in records)
            assert page.locator("#counts span").first.inner_text() == f"Leash faster {count}"
        button.click()
        assert trials[0]["sha256"] in page.locator(".digest").last.inner_text()
        rows = page.locator(".raw tbody tr")
        assert rows.count() == 4
        for i, lang in enumerate(("leash", "c", "rust", "lua")):
            values = [f'{int(r["wall_ns"])/1e6:,.3f}' for r in trials if r["language"] == lang]
            assert rows.nth(i).locator("td").all_text_contents()[1:] == values
        if host == "local":
            page.screenshot(path=folder / "bench-desktop.png", full_page=True)
        button.click()
        for mode in ("cpu", "rss", "rate", "build", "size", "lines", "wall"):
            page.locator(f'#tabs button[data-mode="{mode}"]').click()
            builds = mode in ("build", "size", "lines")
            assert page.locator("#rows > tr").count() == (10 if builds else 20)
            first = page.locator("#rows button").first
            first.click()
            assert page.locator(".raw tbody tr").count() == 4
            first.click()
    page.set_viewport_size({"width": 390, "height": 844})
    page.locator("#peer").select_option("before")
    button.click()
    assert page.locator(".variant").count() == 4
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.screenshot(path=folder / "speedup-mobile.png", full_page=True)
    button.click()
    page.locator("#peer").select_option("lua")
    page.locator("#rows button").first.click()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.locator(".details > td").get_attribute("colspan") == "5"
    assert page.locator("#rows > tr.active > td").nth(4).evaluate(
        "td => td.getBoundingClientRect().right > innerWidth - 20")
    page.screenshot(path=folder / "bench-mobile.png", full_page=True)
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as api:
        browser = api.chromium.launch(channel="chrome")
        exercise(browser.new_context(offline=True, viewport={"width": 1280, "height": 960}).new_page(),
                 Path(sys.argv[1]).resolve())
        browser.close()

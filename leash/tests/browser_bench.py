"""Exercise both archives offline and compare displayed rounds with the raw CSV."""
import csv
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from statistics import median
import sys

from playwright.sync_api import sync_playwright


def milliseconds(value):
    """Match en-US Intl.NumberFormat, including half-microsecond ties."""
    return format(Decimal(value).quantize(Decimal("0.001"), rounding=ROUND_HALF_UP), ",.3f")


def check_rounds(page, path, languages, selected):
    expected = {}
    with path.open() as f:
        for r in csv.DictReader(f):
            row = expected.setdefault(r["case"], {}).setdefault(r["language"], [])
            assert int(r["round"]) == len(row)
            row.append(milliseconds(Decimal(r["wall_ns"]) / 1_000_000))
    assert len(expected) == 20
    widths = {}
    if path.parent.name == "local":
        with (path.parent / "widths/trials.csv").open() as f:
            for r in csv.DictReader(f):
                if int(r["round"]):
                    widths.setdefault(r["case"], {}).setdefault(r["language"], []).append(
                        Decimal(r["wall_ns"]) / 1_000_000)
        assert set(widths) == {"matmul/dense", "chase/wide"}
    for key, records in expected.items():
        button = page.locator(f'#rows button[data-key="{key}"]')
        button.click()
        rows = page.locator(".raw tbody tr")
        assert rows.count() == len(languages)
        if path.parent.name in ("local", "hosted"):
            cells = page.locator(".widths tbody td").all_text_contents()
            expected_cells = []
            if key in widths:
                for suffix, title in (("64", "64-bit"), ("", "Compact")):
                    expected_cells.append(title)
                    for lang in ("leash", "c", "rust"):
                        values = widths[key][lang + suffix]
                        assert len(values) == 12
                        expected_cells.append(milliseconds(median(values)))
            assert cells == expected_cells, (path, key, cells, expected_cells)
        for i, lang in enumerate(languages):
            actual = rows.nth(i).locator("td").all_text_contents()[1:]
            assert len(records[lang]) == 9 and actual == records[lang], (
                path, key, lang, actual, records[lang])
        button.click()
    page.locator(f'#rows button[data-key="{selected}"]').click()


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
        check_rounds(page, root / "paired" / "trials.csv", ("before", "after"), key)
        with (root.parent / "controls.csv").open() as f:
            controls = [r for r in csv.DictReader(f) if r["host"] == host and r["case"] == key]
        assert len(controls) == 4
        assert page.locator(".variant b").all_text_contents() == [
            milliseconds(r["median_ms"]) + " ms" for r in controls]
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
        check_rounds(page, root / "trials.csv", ("leash", "c", "rust", "lua"), key)
        assert trials[0]["sha256"] in page.locator(".digest").last.inner_text()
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

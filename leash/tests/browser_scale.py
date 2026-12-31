"""Exercise the offline scaling explorer in Chrome and save both layouts."""
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


def exercise(page, folder):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((folder / "scale.html").as_uri())
    assert not page.evaluate("navigator.onLine")
    assert page.locator("#models .score").all_text_contents() == [
        "82.05%", "82.05%", "87.45%", "91.60%"]
    assert page.locator("#models .warm span").first.inner_text() == "236.410"
    assert page.locator("#models .trials b").count() == 16
    assert page.locator("#models .median span").last.inner_text() == "4059.548 ms"
    assert page.locator("#models .ticks b").last.inner_text() == "12,252,854,391"
    assert page.locator("#scan .trials b").count() == 9
    assert page.locator("#scan .median span").last.inner_text() == "2031.910 ms"
    assert page.locator("#range").inner_text() == "1–9 of 1,204"
    assert page.locator("#tiles canvas").count() == 16
    assert page.locator("#cases tr").first.locator("th,td").all_text_contents() == ["8", "5", "2", "5"]
    page.screenshot(path=folder / "scale-desktop.png", full_page=True)

    page.locator("#next").click()
    assert page.locator("#range").inner_text() == "10–18 of 1,204"
    page.locator("#prev").click()
    page.get_by_role("button", name="Lost 249").click()
    assert page.locator("#range").inner_text() == "1–9 of 249"
    page.locator("#model").select_option("2")
    assert page.locator("#range").inner_text() == "No matching cases"
    assert page.locator("#next").is_disabled() and page.locator("#prev").is_disabled()
    page.locator("#model").select_option("3")
    assert page.locator("#tiles canvas").count() == 4
    assert page.locator("#cases th").first.inner_text() == "15"
    page.locator("#model").select_option("4")
    page.get_by_role("button", name="Changed 1,647").click()
    page.get_by_role("button", name="True digit 5").click()
    assert page.locator("#digits tr").nth(6).locator("td").last.inner_text() == "+175"
    assert page.locator("#cases tr td:first-of-type").all_text_contents() == ["5"] * 9
    page.locator("#host").select_option("2")
    page.locator("#scanHost").select_option("1")
    assert page.locator("#models .median span").last.inner_text() == "4640.636 ms"
    assert page.locator("#scan .median span").last.inner_text() == "3299.810 ms"
    assert "-28.8%" in page.locator("#saving").inner_text()
    page.locator("#scanHost").select_option("2")
    assert "-20.6%" in page.locator("#saving").inner_text()
    page.set_viewport_size({"width": 390, "height": 840})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.screenshot(path=folder / "scale-mobile.png", full_page=True)
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as api:
        browser = api.chromium.launch(channel="chrome")
        context = browser.new_context(offline=True, viewport={"width": 1280, "height": 980})
        exercise(context.new_page(), Path(sys.argv[1]).resolve())
        browser.close()

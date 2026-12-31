"""Run after tools/show_digits.py. Requires Playwright and an installed Chrome."""
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


def exercise(page, folder):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto((folder / "digits.html").as_uri())
    assert page.locator("#raw").inner_text() == "82.05%"
    assert page.locator("#filtered").inner_text() == "82.07%"
    assert page.locator("#strip canvas").count() == 10
    assert page.locator("#matrix button").count() == 100
    page.get_by_role("button", name="Changed 42", exact=True).click()
    assert page.locator("#rows th").first.inner_text() == "295"
    page.screenshot(path=folder / "digits-desktop.png", full_page=True)
    page.locator("#next").click()
    assert page.locator("#range").inner_text() == "11–20 of 42"
    page.locator("#after").click()
    assert page.locator("#matrix button").first.inner_text() == "878"
    page.locator("#matrix button").nth(1).click()
    assert page.locator("#rows tr").count() == 0
    page.locator("#reset").click()
    page.get_by_role("button", name="Fixed 17", exact=True).click()
    assert page.locator("#rows th").first.inner_text() == "319"
    page.set_viewport_size({"width": 390, "height": 840})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.screenshot(path=folder / "digits-mobile.png", full_page=True)
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as api:
        browser = api.chromium.launch(channel="chrome")
        exercise(browser.new_context(offline=True, viewport={"width": 1280, "height": 980}).new_page(),
                 Path(sys.argv[1]).resolve())
        browser.close()

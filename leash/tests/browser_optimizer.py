"""Check the budget explorer in a disconnected browser with both recorded machines."""
from pathlib import Path
import json
import sys

from playwright.sync_api import sync_playwright


def exercise(page, folder):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto((folder / "optimizer.html").as_uri())
    assert not page.evaluate("navigator.onLine")
    assert page.locator("#ranking button").count() == 9
    for host in ("local", "hosted"):
        source = Path("evidence/optimizer") / host
        report = json.loads((source / "search.json").read_bytes())
        page.locator("#host").select_option(host)
        assert page.locator("#winner").inner_text() == report["winner"]
        assert page.locator("#eligible").inner_text() == "7 of 9"
        if host == "local":
            page.screenshot(path=folder / "optimizer-desktop.png", full_page=True)
        for limit, choice in report["frontier"]:
            page.locator("#cap").select_option(str(limit))
            assert page.locator("#winner").inner_text() == (choice or "No fit")
            assert page.locator(".picked").count() == int(bool(choice))
        page.get_by_role("button", name="middle-1", exact=True).click()
        assert "exceeds" in page.locator("#samples").inner_text()
        page.get_by_role("button", name="full-4", exact=True).click()
        assert "All outputs matched" in page.locator("#samples").inner_text()
        page.locator("#cap").select_option("7324854391")
        assert page.locator("#eligible").inner_text() == "1 of 9"
        page.locator("#reset").click()
        assert page.locator("#winner").inner_text() == report["winner"]
    page.set_viewport_size({"width": 390, "height": 840})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.screenshot(path=folder / "optimizer-mobile.png", full_page=True)
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as api:
        browser = api.chromium.launch(channel="chrome")
        exercise(browser.new_context(offline=True, viewport={"width": 1280, "height": 960}).new_page(),
                 Path(sys.argv[1]).resolve())
        browser.close()

"""Optional full browser exercise using synthetic data and a private local server."""

import csv
import io
import json
import os
import socket
import subprocess
import tempfile
from contextlib import contextmanager
from pathlib import Path
from time import sleep
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def app():
    with tempfile.TemporaryDirectory(dir=ROOT / ".tmp") as tmp:
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        base = f"http://127.0.0.1:{port}"
        env = {
            **os.environ,
            "BRIDGE_HOME": tmp,
            "BRIDGE_DEMO": "1",
            "BRIDGE_PORT": str(port),
        }
        proc = subprocess.Popen([ROOT / "office", "serve"], env=env, cwd=ROOT)
        try:
            for _ in range(100):
                if proc.poll() is not None:
                    raise RuntimeError("Test server exited")
                try:
                    with urlopen(base, timeout=1):
                        break
                except OSError:
                    sleep(0.1)
            else:
                raise RuntimeError("Test server did not start")
            yield base, (Path(tmp) / "token").read_text().strip()
        finally:
            proc.terminate()
            proc.wait(timeout=5)


def exercise(page, base, token):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("console", lambda x: errors.append(x.text) if x.type == "error" else None)
    page.set_default_timeout(6000)

    def click(action):
        page.locator(f'[data-act="{action}"]').click()

    def text(selector, what):
        expect(page.locator(selector)).to_contain_text(what)

    page.goto(base)
    expect(page.locator("#unlock")).to_be_visible()
    page.locator("#unlock input").fill(token)
    page.locator("#unlock button").click()
    text("#auto", "24 groups")
    expect(page.locator("tbody tr")).to_have_count(5)
    for width in (360, 390, 768, 1024, 1440):
        page.set_viewport_size({"width": width, "height": 960})
        assert page.evaluate("document.body.scrollWidth <= window.innerWidth"), width
    click("tab:match")
    expect(page.locator("tbody tr")).to_have_count(19)
    click("tab:review")
    click("detail:0")
    text("#modal", "1840.00")
    click("annotate:0")
    text("#modal-title", "New shared note")
    page.locator("#note button").click()
    text("#content", "Review INV-1042")
    click("view:compare")
    click("export")
    with page.expect_download() as download:
        click("csv:issues")
    data = download.value.path().read_text(encoding="utf-8-sig")
    assert len(list(csv.DictReader(io.StringIO(data)))) == 7
    click("save")
    text(".passages", "5 of 24")
    with page.expect_download() as md:
        page.get_by_role("button", name="Markdown").click()
    assert "INV-1042" in md.value.path().read_text()
    click("close")
    click("search")
    page.locator("#query").fill("Linden")
    page.locator(".hit").first.click()
    text(".passages", "Linden")
    click("close")
    click("workspaces")
    page.locator("#create input").fill("Test client")
    page.locator("#create button").click()
    text("#content", "Start with two tables")
    page.get_by_role("button", name="Import files").click()
    page.locator("#picker").set_input_files(
        [
            {
                "name": "Orders.csv",
                "mimeType": "text/csv",
                "buffer": b"ID,Amount\n0012,380.00\n0048,10.50\n",
            },
            {
                "name": "Bank.tsv",
                "mimeType": "text/plain",
                "buffer": b"ID\tPosted\n0012\t390.00\n0048\t10.5\n",
            },
            {
                "name": "Summary.md",
                "mimeType": "text/plain",
                "buffer": b"April shipment reference ABC001\n\n"
                + b"\n\n".join(f"Entry {i:03}".encode() for i in range(55)),
            },
        ]
    )
    text("#progress", "Summary.md · Imported")
    click("done")
    text("#auto", "2 groups")
    text("tbody", "0012")
    text("tbody", "+10.00")
    click("mode:text")
    expect(page.locator("tbody tr")).to_have_count(2)
    click("view:files")
    page.get_by_role("button", name="Summary.md", exact=False).click()
    text(".passages", "ABC001")
    downloads = []

    def record(req):
        if "/items/" in req.url:
            downloads.append(req.url)

    page.on("request", record)
    with page.expect_download() as exported:
        page.get_by_role("button", name="Markdown").click()
    page.remove_listener("request", record)
    assert len(downloads) == 1 and downloads[0].endswith("/markdown")
    assert "Entry 054" in exported.value.path().read_text()
    page.get_by_role("button", name="Remove item").click()
    page.get_by_role("button", name="Remove", exact=True).click()
    expect(page.locator(".entry")).to_have_count(2)
    click("view:agents")
    for name in ("Desktop reviewer", "Reports"):
        page.locator("#agent-name").fill(name)
        click("grant")
        text("#connections", name)
    expect(page.locator(".grant-row")).to_have_count(2)
    expect(page.locator("#snippet")).to_have_count(0)
    row = page.locator(".grant-row").filter(has_text="Desktop reviewer")
    row.get_by_role("button", name="Show config").click()
    text("#snippet", "--space-id")
    assert token not in page.locator("#snippet").inner_text()
    assert len(json.loads(page.locator("#snippet").inner_text())["mcpServers"]) == 1
    click("close")
    row.get_by_role("button", name="Revoke").click()
    text("#modal", "Desktop reviewer")
    click("confirm")
    text("#toast", "Connection revoked")
    expect(page.locator(".grant-row")).to_have_count(1)
    text("#connections", "Reports")
    click("lock")
    expect(page.locator("#unlock")).to_be_visible()
    page.goto(base + "/opportunity")
    text("#net", "$1,200")
    text("#threshold", "63 firms")
    page.locator("#price").fill("17")
    text("#threshold", "Unreachable")
    assert not errors, errors


if __name__ == "__main__":
    with app() as (base, token), sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            exercise(browser.new_page(), base, token)
            print("Browser flow passed")
        finally:
            browser.close()

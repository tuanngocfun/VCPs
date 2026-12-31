"""Drive purchasing in Chromium using a private server and synthetic exports."""

import csv
import json
from zipfile import ZipFile

from browser_smoke import app
from playwright.sync_api import expect, sync_playwright


def exercise(page, base, token):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on(
        "console", lambda msg: errors.append(msg.text) if msg.type == "error" else None
    )
    page.set_default_timeout(10000)
    modal = page.locator("#modal")
    rows = page.locator(".po-record")

    def click(action):
        page.locator(f'[data-act="{action}"]').click()

    def button(label, container=page):
        return container.get_by_role("button", name=label, exact=True)

    def text(selector, content):
        expect(page.locator(selector)).to_contain_text(content)

    def download(label):
        with page.expect_download() as event:
            button(label).click()
        return event.value.path()

    def responsive(view):
        for width in (360, 768, 1440):
            page.set_viewport_size({"width": width, "height": 960})
            overflow = page.evaluate("""() => [document.documentElement, document.body, document.querySelector('dialog[open]')]
                .filter(el => el && el.scrollWidth > el.clientWidth + 1)
                .map(el => [el.tagName, el.scrollWidth, el.clientWidth])""")
            assert not overflow, (view, width, overflow)

    page.goto(base)
    page.locator("#unlock input").fill(token)
    page.locator("#unlock button").click()
    click("view:purchasing")
    expect(button("Load demo")).to_be_visible()
    responsive("start")
    button("Load demo").click()
    text("#po-history option:checked", "Receiving update")
    text(".po-stat.po-exception", "6")
    text(".po-stat.po-pending", "3")
    text(".po-stat.po-match", "22")
    expect(rows).to_have_count(25)

    # A pending selection should never leave an earlier run actionable.
    def check_inert(route):
        assert page.locator(".po-review").get_attribute("inert") is not None
        route.continue_()

    page.route("**/runs/1?*", check_inert)
    page.locator("#po-history").select_option(index=1)
    expect(page.locator(".po-review")).not_to_have_attribute("inert", "")
    text("#po-history option:checked", "First pass")
    page.unroute("**/runs/1?*", check_inert)
    page.locator("#po-history").select_option(index=0)
    expect(rows.first).to_contain_text("PAPER-A4")
    expect(page.locator(".po-review")).not_to_have_attribute("inert", "")
    button("Next").click()
    expect(rows).to_have_count(6)
    text(".po-bar:last-child", "26–31 of 31")
    button("Previous").click()
    expect(rows).to_have_count(25)
    page.get_by_role("searchbox", name="Find in run").fill("INV-9100")
    button("Search lines").click()
    expect(rows).to_have_count(1)
    expect(rows).to_contain_text("50.00")
    button("Clear filters").click()
    expect(rows).to_have_count(25)

    page.locator("#po-baseline").select_option(index=1)
    text(".po-changes", "Removed 1")
    responsive("comparison")
    page.set_viewport_size({"width": 360, "height": 800})
    button("Changed 1").click()
    expect(rows).to_have_count(1)
    rows.click()
    text("#modal-title", "PAPER-A4")
    expect(page.locator(".po-trace")).to_have_count(2)
    text(".po-trace:first-of-type", "GR-8101")
    text(".po-trace:first-of-type", "INV-9100")
    text(".po-trace:last-of-type", "First pass")
    expect(page.locator(".po-trace").last).not_to_contain_text("GR-8101")
    responsive("trace")
    button("Close", modal).click()
    button("Removed 1").click()
    expect(rows).to_contain_text("VOID")
    rows.click()
    text("#modal", "INV-VOID")
    expect(page.locator(".po-trace")).to_have_count(1)
    button("Close", modal).click()
    button("View sources").click()
    expect(page.locator("#modal .po-origin")).to_have_count(3)
    text("#modal", "Fingerprint")
    responsive("sources")
    button("Close", modal).click()

    # Even while filtered to one prior line, both downloads cover all current lines.
    button("Export").click()
    text("#modal", "31 lines")
    with download("Comparison CSV").open(encoding="utf-8-sig") as stream:
        (removed,) = csv.DictReader(stream)
        assert removed["change"] == "removed" and removed["line"] == "VOID"
        assert removed["old_status"] == "exception" and not removed["new_status"]
    with ZipFile(download("Excel workbook")) as book:
        assert b"Source rows" in book.read("xl/workbook.xml")
    with ZipFile(download("Evidence ZIP")) as package:
        run = json.loads(package.read("run.json"))
        assert len(run["rows"]) == 31
        assert all(r["line"] != "VOID" for r in run["rows"])
        assert set(json.loads(package.read("manifest.json"))["files"]) == {
            "run.json",
            "evidence.xlsx",
        }
    button("Close", modal).click()
    button("Run again").click()
    text("#modal-title", "Run again")
    responsive("settings")
    page.get_by_label("Run name").fill("Price tolerance check")
    page.get_by_label("Unit price tolerance").fill("0.02")
    button("Save run").click()
    text("#po-history option:checked", "Price tolerance check")
    text(".po-stat.po-exception", "5")
    text(".po-stat.po-match", "23")
    text(".po-changes", "tolerance was 0 USD")
    # Both invoice price notes change, but only CLIP-A now matches.
    button("Changed 2").click()
    expect(rows).to_have_count(2)
    click("po:status:match")
    expect(rows).to_have_count(1)
    expect(rows).to_contain_text("CLIP-A")
    expect(rows).to_contain_text("within tolerance")
    click("po:status:pending")
    text(".po-noresult", "No lines match")
    button("Clear filters").first.click()
    expect(rows).to_have_count(25)

    button("Share handoff").click()
    text("#modal", "5 exceptions")
    button("Share report", modal).click()
    text("#toast", "Handoff saved")
    button("Delete run").click()
    text("#modal", "Price tolerance check")
    button("Delete run", modal).click()
    text("#po-history option:checked", "Receiving update")
    expect(page.locator("#po-history option")).to_have_count(2)
    button("Shared memory").click()
    page.locator(".entry").filter(has_text="Price tolerance check").click()
    text(".passages", "No payment approval")
    text(".passages", "INV-9100")
    button("Close", modal).click()

    click("workspaces")
    page.locator("#create input").fill("Procurement team")
    page.locator("#create button").click()
    text("#content", "Start with two tables")
    click("view:purchasing")
    expect(button("Load demo")).to_have_count(0)
    with ZipFile(download("Download sample CSVs")) as samples:
        files = [
            {"name": name, "mimeType": "text/csv", "buffer": samples.read(name)}
            for name in ("Orders.csv", "Receipts.csv", "Invoices.csv")
        ]
    button("Import files").first.click()
    page.locator("#picker").set_input_files(files)
    text("#progress", "Invoices.csv · Imported")
    click("done")
    button("Map columns").click()
    expect(page.locator("#po-config select")).to_have_count(16)
    for role, col in (
        ("orders-price", "3"),
        ("receipts-ref", "3"),
        ("invoices-ref", "4"),
    ):
        expect(page.locator(f'select[name="{role}"]')).to_have_value(col)
    page.get_by_label("Run name").fill("Receiving · Đà Nẵng")
    button("Save run").click()
    text("#po-history option:checked", "Receiving · Đà Nẵng")
    expect(page.locator("#po-history option")).to_have_count(1)
    text(".po-stat.po-exception", "6")
    click("po:status:pending")
    expect(rows).to_have_count(3)
    responsive("imported")
    assert not errors, errors


if __name__ == "__main__":
    with app() as (base, token), sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            exercise(browser.new_page(), base, token)
            print("Purchasing browser flow passed")
        finally:
            browser.close()

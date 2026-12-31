"""Capture the purchasing workflow using only the built-in synthetic fixture."""

import argparse
import csv
import json
import time
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright
from record import POINTER, ROOT, SIZE, TMP, app, encode


def walkthrough(page, base, token, fast):
    start = time.monotonic()
    cues = []
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(8000)
    page.add_init_script(POINTER)

    def cue(step, words):
        cues.append((time.monotonic() - start, step, words))
        print(step, words, flush=True)

    def hold(seconds):
        page.wait_for_timeout(80 if fast else int(1000 * seconds))

    def aim(target):
        target.scroll_into_view_if_needed()
        box = target.bounding_box()
        page.mouse.move(
            box["x"] + box["width"] * 0.5,
            box["y"] + box["height"] * 0.55,
            steps=2 if fast else 20,
        )
        hold(0.2)

    def click(label):
        target = (
            page.get_by_role("button", name=label, exact=True)
            if isinstance(label, str)
            else label
        )
        aim(target)
        target.click()
        hold(0.4)

    def clear_pointer():
        page.evaluate("document.querySelector('#capture-pointer')?.remove()")

    page.goto(base + "/#" + token)
    expect(page.locator("#review-progress")).to_contain_text("5 open")
    assert page.url == base + "/"
    page.evaluate("document.fonts.ready")
    cue(
        "01   /   Purchasing",
        "Office Bridge   •   Match purchase orders, receipts and invoices. The example uses synthetic records.",
    )
    click("Three-way match")
    hold(3)
    cue(
        "02   /   Review",
        "Two exports arrived at different times. We have 31 order lines to review in the new run.",
    )
    click("Load demo")
    expect(page.locator(".po-stat.po-exception")).to_contain_text("6")
    hold(1.1)
    click(page.locator(".po-stat.po-exception"))
    hold(2.4)
    click(page.locator(".po-stat.po-all"))
    cue(
        "03   /   Compare",
        "Compare with the first pass. One line changed, one arrived and one disappeared.",
    )
    select = page.locator("#po-baseline")
    aim(select)
    select.select_option(index=1)
    expect(page.locator(".po-changes")).to_contain_text("Changed 1")
    clear_pointer()
    page.screenshot(path=ROOT / "report" / "purchasing.png")
    hold(2.3)
    click("Changed 1")
    hold(1.7)
    cue(
        "04   /   Trace",
        "Two receipts cover all 100 units. The invoice charges $12.50 per unit against an order price of $12.",
    )
    click(page.locator(".po-record"))
    expect(page.locator(".po-trace")).to_have_count(2)
    clear_pointer()
    page.locator(".po-trace").first.screenshot(path=ROOT / "report" / "purchasing-trace.png")
    aim(page.locator(".po-trace").first.locator(".po-origin").nth(1))
    hold(3.7)
    cue(
        "04   /   Trace",
        "The first pass was missing a shipment. Now the quantity agrees, but the price adds $50.",
    )
    aim(page.locator(".po-trace").last.locator(".po-origin").nth(1))
    hold(3)
    page.keyboard.press("Escape")
    hold(0.6)
    cue(
        "05   /   Export",
        "Save only the changed line as a comparison CSV. The evidence ZIP covers the entire selected run.",
    )
    click("Export")
    with page.expect_download() as event:
        click("Comparison CSV")
    with event.value.path().open(encoding="utf-8-sig") as stream:
        assert len(list(csv.DictReader(stream))) == 1
    hold(0.8)
    with page.expect_download() as event:
        click("Evidence ZIP")
    with ZipFile(event.value.path()) as z:
        assert json.loads(z.read("run.json"))["total"] == 31
    hold(1.7)
    click("Close")
    cue(
        "06   /   Rerun",
        "Test a two-cent tolerance per unit. The earlier run stays intact.",
    )
    click("Run again")
    page.get_by_label("Run name").fill("Two-cent tolerance")
    field = page.get_by_label("Unit price tolerance")
    aim(field)
    field.fill("0.02")
    hold(1.7)
    click("Save run")
    expect(page.locator(".po-stat.po-exception")).to_contain_text("5")
    hold(1.4)
    cue(
        "06   /   Rerun",
        "Two explanations changed. Only CLIP-A moved into the matched group.",
    )
    click("Changed 2")
    click(page.locator(".po-stat.po-match"))
    expect(page.locator(".po-record")).to_contain_text("CLIP-A")
    hold(3.2)
    cue(
        "07   /   Handoff",
        "The owner can share all five exceptions and three pending lines with workspace readers.",
    )
    click("Share handoff")
    hold(3.1)
    click("Share report")
    expect(page.locator("#toast")).to_contain_text("Handoff saved")
    hold(0.8)
    click("Shared memory")
    cue(
        "07   /   Handoff",
        "The report includes source references. A person still needs to investigate before any payment.",
    )
    click(page.locator(".entry").filter(has_text="Two-cent tolerance"))
    expect(page.locator(".passages")).to_contain_text("INV-9100")
    clear_pointer()
    hold(4.1)
    assert not errors, errors
    return cues


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    TMP.mkdir(exist_ok=True)
    with app() as (base, token), sync_playwright() as pw:
        browser = pw.chromium.launch()
        opts = (
            {}
            if args.check
            else {"record_video_dir": str(TMP), "record_video_size": SIZE}
        )
        context = browser.new_context(viewport={"width": 1778, "height": 900}, **opts)
        page = context.new_page()
        try:
            timings = walkthrough(page, base, token, args.check)
        finally:
            context.close()
            browser.close()
        if not args.check:
            source = page.video.path()
            (TMP / "purchasing-timing.json").write_text(
                json.dumps([str(source), timings])
            )
            encode(source, timings, "three-way")

"""Functional browser test for decision snapshots and monthly mapping reuse."""

import csv
import io

from browser_smoke import app
from playwright.sync_api import expect, sync_playwright


def exercise(page, base, token):
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def click(action):
        page.locator(f'[data-act="{action}"]').click()

    def text(selector, value):
        expect(page.locator(selector)).to_contain_text(value)

    page.goto(base)
    page.locator("#unlock input").fill(token)
    page.locator("#unlock button").click()
    text("#review-progress", "5 open")
    click("detail:0")
    page.locator("#review-state").select_option("follow_up")
    page.locator("#review-comment").fill("Request corrected ledger from vendor")
    click("apply-review")
    text("#review-progress", "4 open")
    text('[data-act="tab:review"]', "Flagged")
    click("tab:match")
    click("tab:review")
    text(".review-label", "Follow up")
    page.reload()
    text(".review-label", "Follow up")
    click("mappings")
    page.locator("#mapping-name").fill("Month-end check")
    click("save-mapping")
    text("#mapping-select", "Month-end check")
    text("#mapping-preview", "Invoice ID")
    click("close")
    click("mode:text")
    text("#review-progress", "0 follow up")
    click("mappings")
    click("apply-mapping")
    text("#err", "Check the direction")
    page.locator("#mapping-confirm").check()
    click("apply-mapping")
    text("#review-progress", "1 follow up")
    click("swap")
    text("#review-progress", "0 follow up")
    click("mappings")
    page.locator("#mapping-confirm").check()
    click("apply-mapping")
    text("#err", "No settings changed")
    click("close")
    click("swap")
    text("#review-progress", "1 follow up")
    click("export")
    with page.expect_download() as csv_data:
        click("csv:issues")
    records = list(
        csv.DictReader(
            io.StringIO(csv_data.value.path().read_text(encoding="utf-8-sig"))
        )
    )
    assert records[0]["review_state"] == "follow_up"
    assert all(not record["review_comment"] for record in records[1:])
    click("save")
    text(".passages", "Request corrected ledger from vendor")
    text(".passages", "No payment approval")
    click("close")
    click("view:compare")
    click("mappings")
    page.set_viewport_size({"width": 360, "height": 780})
    assert page.locator("#modal").evaluate("e => e.scrollWidth <= e.clientWidth")
    click("remove-mapping")
    page.get_by_role("button", name="Remove", exact=True).click()
    expect(page.locator("#mapping-select")).to_have_count(0)
    click("close")
    text("#review-progress", "1 follow up")
    assert not errors, errors


if __name__ == "__main__":
    with app() as (base, token), sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            exercise(browser.new_page(), base, token)
            print("Workflow browser test passed")
        finally:
            browser.close()

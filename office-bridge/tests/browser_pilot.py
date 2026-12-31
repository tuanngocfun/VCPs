"""Headless commercial scorecard checks for the served and offline planning memo."""

import json

from browser_smoke import ROOT, app
from playwright.sync_api import expect, sync_playwright


def exercise(page, url):
    failures = []
    requests = []
    page.on("pageerror", lambda error: failures.append(str(error)))
    page.on(
        "console",
        lambda event: failures.append(event.text) if event.type == "error" else None,
    )
    page.set_default_timeout(3500)
    page.goto(url + "#trial")
    page.on("request", lambda request: requests.append(request.url))

    def check(selector, expected):
        expect(page.locator("#" + selector)).to_have_text(expected)

    def fill(field, value):
        page.locator("#" + field).fill(str(value))

    def record():
        with page.expect_download() as result:
            page.locator("#downloadTrial").click()
        return json.loads(result.value.path().read_text())

    check("net", "$1,200")
    check("threshold", "63 firms")
    check("buyerNet", "—")
    expect(page.locator("#downloadTrial")).to_be_disabled()
    page.locator("#loadExample").click()
    check("trialSource", "Illustrative example")
    check("precision", "80.0%")
    check("recall", "88.9%")
    check("savedTime", "40.00")
    check("hoursFreed", "4.00")
    check("buyerGross", "$120")
    check("buyerPrice", "$49")
    check("buyerSetup", "$75")
    check("buyerNet", "$71")
    check("payback", "2")
    expect(page.locator("#trialStatus")).to_contain_text("1 missed issue")
    for width in (1440, 850, 390, 320):
        page.set_viewport_size({"width": width, "height": 960})
        assert page.evaluate("document.body.scrollWidth <= innerWidth"), width
    page.set_viewport_size({"width": 1440, "height": 960})
    example = record()
    assert example["source"] == "Illustrative example"
    assert example["review"] == {
        "minutesSavedPer100": 40,
        "trueNegatives": 89,
        "recallPercent": 88.89,
        "precisionPercent": 80,
    }
    assert example["projection"]["monthlyCapacityValueAfterFee"] == 71
    assert example["projection"]["fullMonthsToRecoverSetup"] == 2

    # Shared price changes affect both models. Only buyer inputs affect the trial.
    fill("price", 120)
    check("buyerNet", "$0")
    check("payback", "Unreachable")
    check("net", "$8,300")
    fill("price", "")
    check("net", "—")
    check("buyerNet", "—")
    expect(page.locator("#downloadTrial")).to_be_disabled()
    page.locator('#model button[type="reset"]').click()
    check("buyerNet", "$71")
    fill("fixed", "")
    check("net", "—")
    check("buyerNet", "$71")
    fill("fixed", "2000")
    fill("assistedMinutes", "100")
    check("savedTime", "-10.00")
    check("hoursFreed", "-1.00")
    check("buyerNet", "-$79")
    check("payback", "Unreachable")
    check("trialSource", "Illustrative example")
    fill("groups", "0")
    expect(page.locator("#downloadTrial")).to_be_disabled()
    fill("groups", "10")
    expect(page.locator("#trialStatus")).to_contain_text("exceed")
    check("buyerNet", "—")
    fill("misses", "0.5")
    expect(page.locator("#downloadTrial")).to_be_disabled()
    fill("misses", 0)
    fill("hits", 0)
    fill("falseAlarms", 0)
    check("precision", "N/A")
    check("recall", "N/A")
    expect(page.locator("#trialStatus")).to_contain_text("No actual issues")
    fill("misses", 1)
    check("precision", "N/A")
    check("recall", "0.0%")
    fill("setupMinutes", 0)
    check("payback", "0")
    fill("groups", 20000)
    fill("hits", 19999)
    check("recall", ">99.9%")
    fill("hits", 1)
    fill("misses", 19999)
    check("recall", "<0.1%")

    page.locator("#clearTrial").click()
    expect(page.locator("#downloadTrial")).to_be_disabled()
    check("buyerNet", "—")
    check("trialSource", "Manual entry")
    for field, value in {
        "groups": 10,
        "manualMinutes": 10,
        "assistedMinutes": 5,
        "hits": 3,
        "falseAlarms": 0,
        "misses": 0,
        "monthlyGroups": 200,
        "hourlyCost": 30,
        "setupMinutes": 120,
    }.items():
        fill(field, value)
    check("buyerGross", "$50")
    check("buyerNet", "$1")
    check("payback", "60")
    check("precision", "100.0%")
    check("recall", "100.0%")
    result = record()
    assert result["source"] == "Manual entry"
    assert result["inputs"]["groups"] == 10
    assert result["inputs"]["monthlyFee"] == 49
    assert result["projection"]["setupCost"] == 60
    assert result["projection"]["monthlyHoursFreed"] == 1.67
    assert not requests, requests
    assert not failures, failures
    page.reload()
    check("buyerNet", "—")


if __name__ == "__main__":
    with app() as (base, _), sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            for url in (base + "/opportunity", (ROOT / "opportunity.html").as_uri()):
                exercise(browser.new_page(), url)
                print("Scorecard flow passed", url.split(":")[0])
        finally:
            browser.close()

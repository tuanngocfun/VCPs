#!/usr/bin/env python3
"""Kiểm thử bản HTML độc lập. Chạy python3 -B browser_test.py Threadkeeper-ABC.html."""
import argparse
from collections import Counter
import json
from pathlib import Path
from itertools import permutations, product

from playwright.sync_api import sync_playwright


BUILD = Path(__file__).resolve().parent / "build"
OUTCOMES = ("same", "partial", "different", "changed", "unsure", "pass", "missing")
AGENCY = ("1", "2", "3", "4", "5", "pass")
MARK = "DấuRiêng"


def check_view(page):
    """Kiểm tra cả chiều rộng thực tế và các nút khi phóng to cỡ chữ mặc định."""
    issues = page.evaluate("""() => {
        const root = document.documentElement, issues = []
        if (root.scrollWidth > root.clientWidth + 1) issues.push('tràn trang')
        if (root.clientWidth > window.screen.width + 1) issues.push('thiếu viewport')
        for (const el of document.querySelectorAll('button, select, input, textarea')) {
            const r = el.getBoundingClientRect()
            if (r.width && (r.left < -1 || r.right > root.clientWidth + 1))
                issues.push(el.id || el.tagName)
        }
        return issues
    }""")
    assert not issues, issues


def check_private(page, erased=False):
    assert MARK not in page.locator("body").inner_text(), "Lộ dấu riêng ở bước khác"
    assert page.evaluate("!localStorage.length && !sessionStorage.length")
    assert MARK not in page.url
    if erased:
        assert page.locator("#order").is_visible()
        assert not page.locator("#export").is_visible()
        assert page.evaluate("""token =>
            !document.body.textContent.includes(token) &&
            ![...document.querySelectorAll('input, textarea')].some(e => e.value.includes(token))
        """, MARK), "Dấu riêng vẫn còn sau khi xóa"


def start(page, order, parallel):
    if parallel:
        page.select_option("#design", "parallel")
    orders = page.locator("#order option").evaluate_all("opts => opts.map(o => o.value)")
    assert [v for v in orders if v] == [str(i+1) for i in range(18 if parallel else 6)]
    page.select_option("#order", str(order))
    page.click("#begin")
    check_view(page)


def run_round(page, order, position, parallel, summaries):
    prompt = page.locator("#prompt")
    question = prompt.inner_text().strip()
    assert prompt.is_visible() and question
    check_private(page)
    field = page.locator("#selfcue")
    assert field.input_value() == "" and field.get_attribute("maxlength") == "40"
    if position == 1:
        field.fill("   ")
        if page.is_enabled("#pause"):
            page.click("#pause")
        assert field.is_visible(), "Dấu chỉ gồm khoảng trắng đã được chấp nhận"
    token = f"{MARK}{order}v{position}"
    mark = token.ljust(40, "t") if parallel else token + " <i>lá</i> & mưa"
    field.fill(mark if parallel else f"  {mark}  ")
    page.click("#pause")
    assert not field.is_visible()
    assert not page.is_visible("#finish")
    check_private(page)
    check_view(page)
    page.click("#practiceSkip")
    assert not page.is_visible("#finish")
    check_private(page)
    page.click("#resume")
    check_view(page)
    arm = page.locator("#condition").inner_text().strip()[0]
    assert arm in "ABC"
    if parallel:
        assert arm == "ABC"[(order - 1) // 6]
    reminder = page.locator("#reminder")
    cue = reminder.text_content().strip()
    if arm == "C":
        assert reminder.is_visible() and reminder.inner_text().strip() == mark
        assert page.locator("body").inner_text().count(MARK) == 1
    else:
        check_private(page)
        if arm == "A":
            assert not cue
        else:
            assert reminder.is_visible() and reminder.inner_text().strip()
            assert cue == summaries.setdefault(question, cue)
            if parallel and position == 1:
                page.screenshot(path=BUILD / "mobile-B.png", full_page=True)

    index = 3 * (order - 1) + position - 1
    outcome = OUTCOMES[index % len(OUTCOMES)]
    agency = AGENCY[index % len(AGENCY)]
    lost = outcome == "missing"
    page.click("#lost" if lost else "#finish")
    check_view(page)
    match = page.locator("#match")
    if lost:
        assert match.is_disabled() and match.input_value() == "missing"
    else:
        match.select_option(outcome)
    page.select_option("#agency", agency)
    page.click("#next")
    check_private(page)
    return arm, outcome, None if agency == "pass" else int(agency)


def read_export(page, order, parallel, expected):
    check_view(page)
    with page.expect_download() as event:
        page.click("#export")
    download = event.value
    data = json.loads(download.path().read_text(encoding="utf-8-sig"))
    download.delete()
    assert MARK not in json.dumps(data, ensure_ascii=False)
    assert data["schema"] == ("threadkeeper-abc-parallel-1" if parallel else "threadkeeper-abc-1")
    assert data["order"] == order
    rounds = data["rounds"]
    assert len(rounds) == 3 and sorted(r["topic"] for r in rounds) == [1, 2, 3]
    for pos, (row, answer) in enumerate(zip(rounds, expected), 1):
        assert row["position"] == pos
        assert (row["arm"], row["outcome"], row["agency"]) == answer
        assert row["skipped"] is True and row["breakMs"] >= 0
        if answer[1] == "missing":
            assert row["replyMs"] is None
        else:
            assert row["replyMs"] >= 0
    return rounds


def exercise(browser, url, mobile):
    size = {"width": 320, "height": 720} if mobile else {"width": 1280, "height": 900}
    context = browser.new_context(offline=True, accept_downloads=True, service_workers="block",
                                  viewport=size, screen=size, locale="vi-VN",
                                  is_mobile=mobile, has_touch=mobile, reduced_motion="reduce")
    issues = []

    def restrict(route):
        target = route.request.url
        if target == url or target.startswith(("blob:", "data:")):
            route.continue_()
        else:
            issues.append("Yêu cầu ngoài tệp HTML")
            route.abort()

    context.route("**/*", restrict)
    page = context.new_page()
    page.set_default_timeout(3500)
    page.on("pageerror", lambda error: issues.append(str(error)))
    page.on("websocket", lambda _: issues.append("WebSocket"))
    page.on("dialog", lambda dialog: dialog.accept())
    page.on("console", lambda msg: issues.append("Dấu riêng trong log") if MARK in msg.text else None)
    if mobile:
        context.new_cdp_session(page).send("Page.setFontSizes", {"fontSizes": {"standard": 20}})
    page.goto(url)
    assert page.locator("html").get_attribute("lang").lower().startswith("vi")
    check_view(page)
    if not mobile:
        page.screenshot(path=BUILD / "desktop.png", full_page=True)

    # Xóa ngay khi nhập, sau đó thử lại trong cùng trang.
    start(page, 1, False)
    page.fill("#selfcue", MARK)
    page.click("#erase")
    check_private(page, erased=True)

    sessions, summaries = [], {}
    for parallel, orders in [(False, range(1, 7)), (True, (1, 7, 13))]:
        for order in orders:
            if mobile != (parallel or order > 3):
                continue
            print(f"{size['width']} px, {'song song' if parallel else 'bắt chéo'}, mã {order}", flush=True)
            start(page, order, parallel)
            expected = [run_round(page, order, pos, parallel, summaries) for pos in (1, 2, 3)]
            rows = read_export(page, order, parallel, expected)
            if not parallel:
                sessions.append(rows)
            page.click("#erase")
            check_private(page, erased=True)
            assert not issues, issues
    context.close()
    return sessions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path)
    url = parser.parse_args().html.resolve(strict=True).as_uri()
    BUILD.mkdir(exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        sessions = exercise(browser, url, False) + exercise(browser, url, True)
        browser.close()
    assert {tuple(r["arm"] for r in rows) for rows in sessions} == set(permutations("ABC"))
    for key in ("position", "topic"):
        pairs = Counter((row["arm"], row[key]) for rows in sessions for row in rows)
        assert pairs == {pair: 2 for pair in product("ABC", (1, 2, 3))}, pairs
    print("Đạt 6 mã bắt chéo và 3 mã song song, tổng cộng 27 lượt mô phỏng.")


if __name__ == "__main__":
    main()

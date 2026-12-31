"""Re-record the synthetic walkthrough in Chromium. Run from the project root."""

import argparse
import json
import sys
import time
from pathlib import Path

import imageio_ffmpeg
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tests"))
from browser_smoke import app

OUT = ROOT / "media"
TMP = ROOT / ".tmp"
SIZE = {"width": 1600, "height": 810}
POINTER = """
document.addEventListener("mousemove", event => {
  const container = document.querySelector("dialog[open]") || document.body;
  let pointer = document.getElementById("capture-pointer");
  if (!pointer) {
    pointer = document.createElement("span");
    pointer.id = "capture-pointer";
    Object.assign(pointer.style, {position:"fixed",width:"19px",height:"19px",border:"3px solid white",
      boxShadow:"0 0 0 7px rgba(13,134,99,.25),0 2px 7px #063e3280",borderRadius:"50%",
      pointerEvents:"none",zIndex:"99999",background:"#057357",transform:"translate(-50%,-50%)"});
  }
  if(pointer.parentNode !== container) container.appendChild(pointer);
  pointer.style.left=event.clientX+"px"; pointer.style.top=event.clientY+"px";
},true);
document.addEventListener("pointerdown", () => {
  const pointer=document.getElementById("capture-pointer");
  if(pointer) pointer.animate([{boxShadow:"0 0 0 8px #13bc9580"},{boxShadow:"0 0 0 26px #13bc9500"}],{duration:410});
},true);
"""


def walkthrough(page, base, token, fast):
    start = time.monotonic()
    timings = []
    errors = []
    page.set_default_timeout(8000)
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.add_init_script(POINTER)

    def hold(seconds):
        page.wait_for_timeout(55 if fast else int(seconds * 1000))

    def cue(chapter, words):
        timings.append((time.monotonic() - start, chapter, words))
        print(chapter, words, flush=True)

    def act(key):
        return page.locator(f'[data-act="{key}"]')

    def aim(el):
        el.scroll_into_view_if_needed()
        box = el.bounding_box()
        page.mouse.move(
            box["x"] + box["width"] * 0.52,
            box["y"] + box["height"] * 0.55,
            steps=2 if fast else 22,
        )
        hold(0.25)

    def click(el):
        if isinstance(el, str):
            el = act(el)
        aim(el)
        el.click()
        hold(0.38)

    def enter(selector, value):
        field = page.locator(selector)
        click(field)
        field.press_sequentially(value, delay=0 if fast else 48)
        hold(0.3)

    def capture(selector, name):
        page.evaluate("document.querySelector('#capture-pointer')?.remove()")
        page.locator(selector).screenshot(path=ROOT / "report" / (name + ".png"))

    page.goto(base + "/#" + token)
    expect(page.locator("#review-progress")).to_contain_text("5 open")
    assert page.url == base + "/"
    page.evaluate("document.fonts.ready")
    hold(0.4)
    page.screenshot(path=ROOT / "preview.png", full_page=True)
    cue(
        "01   /   Compare",
        "Office Bridge   •   Check a vendor invoice export against the ledger. All data here is synthetic.",
    )
    hold(3.7)
    aim(page.locator(".source.left .pair"))
    cue(
        "01   /   Compare",
        "Match Invoice ID to Reference. Compare the amounts. Of 24 IDs, five need review.",
    )
    hold(2)
    aim(act("tab:review"))
    hold(1.45)
    click("detail:0")
    cue(
        "02   /   Review",
        "INV-1042 is 360 lower in the ledger. Check the two source rows before deciding why.",
    )
    hold(3.5)
    aim(page.locator("#review-state"))
    page.locator("#review-state").select_option("follow_up")
    cue(
        "02   /   Review",
        "Record a follow-up. No payment is approved and neither source file changes.",
    )
    enter("#review-comment", "Check the original invoice with Linden Print.")
    capture("#modal", "decision")
    hold(1.5)
    click("apply-review")
    expect(page.locator("#review-progress")).to_contain_text("4 open")
    hold(1.3)
    click("detail:2")
    cue(
        "02   /   Review",
        "One invoice, two ledger entries. The duplicate stays unpaired so a reviewer can inspect both.",
    )
    hold(4)
    click("close")
    click("mappings")
    cue(
        "03   /   Reuse",
        "Save the four column names and the comparison mode for the next close.",
    )
    enter("#mapping-name", "Monthly vendor check")
    click("save-mapping")
    expect(page.locator("#mapping-preview")).to_contain_text("Invoice ID")
    hold(1.5)
    cue(
        "03   /   Reuse",
        "Check which file comes first and confirm the units. A missing header blocks reuse.",
    )
    click(page.locator("#mapping-confirm"))
    capture("#modal", "mapping")
    hold(2)
    click("apply-mapping")
    expect(page.locator("#review-progress")).to_contain_text("1 follow up")
    click("export")
    cue(
        "04   /   Handoff",
        "Export just the exceptions. The CSV includes the review decision and each original row.",
    )
    hold(2)
    with page.expect_download() as export:
        click("csv:issues")
    assert "Linden Print" in export.value.path().read_text()
    hold(1.1)
    click("save")
    expect(page.locator(".passages")).to_contain_text("Check the original invoice")
    cue(
        "04   /   Handoff",
        "Save a searchable snapshot for the next reviewer, then download it as Markdown.",
    )
    hold(3)
    with page.expect_download() as md:
        click(page.get_by_role("button", name="Markdown"))
    assert "INV-1042" in md.value.path().read_text()
    hold(1)
    click("close")
    click("search")
    cue(
        "05   /   Find evidence",
        "Search across the source files, notes and saved reports. Every hit has a location.",
    )
    enter("#query", "INV-1042")
    expect(page.locator(".hit").first).to_be_visible()
    hold(3.4)
    click("close")
    click("view:agents")
    cue(
        "06   /   Agent access",
        "Give each assistant a separate read-only connection to this workspace.",
    )
    for name in ("Review desk", "Temporary reader"):
        enter("#agent-name", name)
        click("grant")
        expect(page.locator("#connections")).to_contain_text(name)
    assert not page.locator("#snippet").count()
    capture("#connections", "connections")
    cue(
        "06   /   Agent access",
        "Remove the temporary reader. Review desk keeps access. Downloaded copies stay with their recipients.",
    )
    click(
        page.locator(".grant-row")
        .filter(has_text="Temporary reader")
        .get_by_role("button", name="Revoke")
    )
    hold(1.8)
    click("confirm")
    expect(page.locator(".grant-row")).to_have_count(1)
    hold(2.2)
    cue(
        "07   /   Pilot",
        "A separate example measures time and quality on 100 synthetic groups.",
    )
    page.goto(base + "/opportunity#trial")
    page.evaluate(
        "document.documentElement.style.zoom='0.85';document.getElementById('trial').scrollIntoView()"
    )
    hold(1.2)
    click(page.locator("#loadExample"))
    expect(page.locator("#buyerNet")).to_contain_text("$71")
    hold(1)
    cue(
        "07   /   Pilot",
        "The example frees four hours a month. One missed issue still needs investigation.",
    )
    hold(4.7)
    cue(
        "07   /   Pilot",
        "Save the scorecard and test again with a human reviewer before offering a paid repeat.",
    )
    with page.expect_download() as evidence:
        click(page.locator("#downloadTrial"))
    json.loads(evidence.value.path().read_text())
    hold(3.5)
    assert not errors, errors
    return timings


def timestamp(seconds, vtt=False):
    units = 1000 if vtt else 100
    whole, part = divmod(round(max(0, seconds) * units), units)
    mins, sec = divmod(whole, 60)
    hour, minute = divmod(mins, 60)
    if vtt:
        return f"{hour:02}:{minute:02}:{sec:02}.{part:03}"
    return f"{hour}:{minute:02}:{sec:02}.{part:02}"


def encode(source, cues, stem="walkthrough"):
    import subprocess

    offset = cues[0][0]
    subtitles = """[Script Info]
ScriptType: v4.00+
PlayResX: 1600
PlayResY: 900
WrapStyle: 2
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Topic,DejaVu Sans,21,&H00CDF5A1,&H00000000,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,4,34,0,0,1
Style: Copy,DejaVu Sans,24,&H00FFFFFF,&H00000000,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,4,310,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    vtt = "WEBVTT\n\n"
    for i, (t, chapter, words) in enumerate(cues):
        duration = cues[i + 1][0] - t if i + 1 < len(cues) else 4.1
        start, end = t - offset, t - offset + duration
        vtt += f"{timestamp(start, True)} --> {timestamp(end, True)}\n{chapter} · {words}\n\n"
        for style, txt, x in [("Topic", chapter, 32), ("Copy", words, 284)]:
            subtitles += f"Dialogue: 0,{timestamp(start)},{timestamp(end)},{style},,0,0,0,,{{\\pos({x},855)}}{txt}\n"
    (TMP / "labels.ass").write_text(subtitles)
    (OUT / f"{stem}.vtt").write_text(vtt.rstrip() + "\n")
    subprocess.run(
        [
            imageio_ffmpeg.get_ffmpeg_exe(),
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-ss",
            f"{offset:.3f}",
            "-i",
            str(source),
            "-vf",
            "setpts=PTS-STARTPTS,fps=20,pad=1600:900:0:0:color=0x112e2b,drawbox=x=0:y=810:w=1600:h=3:color=0x32b289:t=fill,ass=.tmp/labels.ass",
            "-t",
            f"{end:.3f}",
            "-threads",
            "3",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "22",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-an",
            str(OUT / f"{stem}.mp4"),
        ],
        check=True,
        cwd=ROOT,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--check", action="store_true", help="Validate actions without recording"
    )
    args = parser.parse_args()
    TMP.mkdir(exist_ok=True)
    with app() as (base, token), sync_playwright() as pw:
        browser = pw.chromium.launch()
        kwargs = (
            {}
            if args.check
            else {"record_video_dir": str(TMP), "record_video_size": SIZE}
        )
        context = browser.new_context(viewport={"width": 1778, "height": 900}, **kwargs)
        page = context.new_page()
        try:
            cues = walkthrough(page, base, token, args.check)
        finally:
            context.close()
            browser.close()
        if not args.check:
            source = page.video.path()
            (TMP / "timing.json").write_text(json.dumps([str(source), cues]))
            encode(source, cues)

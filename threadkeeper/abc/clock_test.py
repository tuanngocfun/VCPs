"""Check all assignment cards, real scoring code, unskipped breaks and erasure.
The Chromium clock is simulated to keep the test independent of scheduler load.
"""
from pathlib import Path
import json
import tempfile
from playwright.sync_api import sync_playwright
from describe import describe, validate

with sync_playwright() as tool, tempfile.TemporaryDirectory() as temp:
    browser = tool.chromium.launch(args=['--disable-gpu'])
    page = browser.new_page(offline=True, viewport={"width":320,"height":800})
    errors = []
    page.on("pageerror",lambda err:errors.append(str(err)))
    page.clock.install()
    page.set_default_timeout(4000)
    page.goto(Path(__file__).with_name('Threadkeeper-ABC.html').as_uri())
    page.clock.pause_at(page.evaluate("new Date(Date.now()+2000).toISOString()"))
    def click(key):
        page.eval_on_selector('#'+key,'e=>{if(e.disabled||e.closest("[hidden]"))throw Error(e.id);e.click()}')
    def set_value(key,value):
        page.eval_on_selector('#'+key,'(e,v)=>{e.value=v;e.dispatchEvent(new Event("input"));e.dispatchEvent(new Event("change"))}',value)
    paths=[]
    for card in range(1,19):
        set_value('design','parallel')
        set_value('order',str(card))
        click('begin')
        for i in range(3):
            set_value('selfcue','nhắc riêng')
            click('pause')
            page.clock.fast_forward(29999)
            assert not page.is_visible('#resume')
            page.clock.fast_forward(125)
            assert page.is_visible('#resume')
            click('resume')
            page.clock.fast_forward(16001)
            click('finish')
            set_value('match',['same','changed','different'][i])
            set_value('agency','pass')
            click('next')
        path=Path(temp)/f'{card}.json'
        with page.expect_download() as event:
            click('export')
        event.value.save_as(path)
        data=json.loads(path.read_text())
        validate(data)
        assert data['order']==card
        assert all(30000<=r['breakMs']<30300 and r['replyMs']>=16001 for r in data['rounds'])
        paths.append(path)
        click('erase')
    result=describe(paths)
    assert result['practiceFiles']==0 and result['files']==18
    for arm in result['arms'].values():
        assert arm['files']==6 and arm['rounds']==18 and arm['outcomes']['changed']==6
        assert arm['sameOverAll']==1/3 and arm['medianAgency'] is None
    click('begin')
    set_value('selfcue','private')
    click('pause')
    click('erase')
    page.clock.fast_forward(31000)
    assert page.is_visible('#order') and not page.is_visible('#resume')
    browser.close()
    assert not errors, errors
    print("Verified 18 parallel cards, 54 synthetic rounds with simulated clock, late answers, erasure and offline export analysis.")

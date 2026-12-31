"""Browser checks for the long-context and 4-bit outlier labs. Run after build.py with Python Playwright."""
from pathlib import Path
from playwright.sync_api import sync_playwright

from test_gpu import SVG_LAYOUT_CHECK

URL = Path(__file__).with_name('index.html').resolve().as_uri()
SVGS = '.mm-lab svg[role=img]:not([data-recall])'


def check_numbers(page):
    page.evaluate("""() => {
      const near=(a,b,e,m)=>{if(!(Math.abs(a-b)<=e))throw Error(`${m}: got ${a}, expected ${b}`)};
      const {cost,deepseek,recall}=contextModel,S=131072,kv=2*32*8*128*2;
      const fits={full:3,window:13,sparse:3,latent:13,state:14};
      for(const id in fits)near(cost(id,S).fits,fits[id],0,id+' chats at 128K');
      near(cost('full',S).stored,kv*S,0,'full cache');
      near(cost('latent',S).stored,2*32*576*S,0,'latent cache');
      near(cost('window',2048).stored,cost('full',2048).stored,0,'window equals full below its size');
      near(cost('sparse',S).read/1e9,.822,.001,'sparse read');
      near(cost('state',S).stored-8*4096*S,24*32*128*128*2,0,'fixed state');
      near(deepseek({}),3514.25,1e-9,'V4-Flash bytes');
      near(deepseek({share:true}),652,0,'shared'); near(deepseek({share:true,light:true}),1630,0,'lighter merging');
      near(deepseek({share:true,light:true,fp4:true}),890,0,'V4.1-Flash bytes');
      const mean=a=>a.reduce((x,y)=>x+y,0)/a.length,d=recall(64,'delta'),a=recall(64,'add');
      near(d[63],0,1e-9,'last delta write is exact');
      if(!(mean(d.slice(-8))<mean(d.slice(0,8))/2))throw Error('delta memory should fade with age');
      if(!(mean(a)>mean(d)))throw Error('additive memory should be worse');
      const {quantize,small,summary,bits,CODES}=fp4Model;
      near(CODES.length,8,0,'E2M1 magnitudes');
      near(quantize(small,8)[0].s,4,0,'scale of 8'); near(quantize(small,4)[0].s,.5,0,'scale of first 4');
      near(summary(quantize(small,8),7).lost,4,0,'lost in one block'); near(summary(quantize(small,4),7).lost,2,0,'lost in two blocks');
      near(bits(32),4.25,0,'bits, 32'); near(bits(16),4.5,0,'bits, 16');
      for(const fitted of [false,true])for(let e=-3;e<8;e+=.13)for(const q of quantize([2**e,.3,-1],3,fitted))
        if(Math.abs(q.x)/q.s>6+1e-9)throw Error('clipped at '+2**e);
    }""")
    print('Memory, recall, 890-byte and E2M1 figures match their inputs')


def slide(page, selector, value):
    page.locator(selector).evaluate('(el,v)=>{el.value=v;el.dispatchEvent(new Event("input"))}', str(value))


def healthy(page, where):
    bad = page.evaluate(SVG_LAYOUT_CHECK, SVGS)
    assert not bad, f'{where}: {bad[:5]}'
    assert page.evaluate('document.documentElement.scrollWidth-innerWidth') <= 1, where + ' overflows'
    assert not page.locator('.katex-error').count(), where


def check_context(page, width):
    page.goto(URL + '#round/long-context')
    page.wait_for_selector('.mm-lab [data-tape] rect')
    say = page.locator('[data-say]')
    for plan in ('full', 'window', 'sparse', 'latent', 'state'):
        page.locator(f'[data-plan={plan}]').click()
        for exp in (12, 14, 17, 20):
            slide(page, '[data-in=ctx]', exp)
            for needle in (0, 31):
                slide(page, '[data-in=needle]', needle)
                healthy(page, f'{width}px {plan} 2^{exp} fact {needle}')
    page.locator('[data-plan=window]').click()
    slide(page, '[data-in=ctx]', 17)
    slide(page, '[data-in=needle]', 0)
    assert 'Only 8 of 32' in say.inner_text()
    assert page.locator('[data-tape] [data-k=gone]').count() == 6 * 31
    slide(page, '[data-in=needle]', 31)
    assert 'All 32 layers' in say.inner_text()
    slide(page, '[data-in=users]', 13)
    assert 'more memory' not in say.inner_text()
    slide(page, '[data-in=users]', 14)
    assert '14 chats need more memory' in say.inner_text()
    for n in (8, 192):
        slide(page, '[data-in=facts]', n)
        assert page.locator('[data-recall=delta] rect').count() == n
    assert page.locator('[data-sw=light]').is_disabled()
    for name in ('share', 'light', 'fp4'):
        page.locator(f'[data-sw={name}]').click()
    assert '890' in page.locator('[data-ds]').inner_text()
    page.locator('[data-guess="1"]').click()
    assert 'Right.' in page.locator('[data-glm]').inner_text()
    healthy(page, f'{width}px after every control')


def check_fp4(page, width):
    page.goto(URL + '#round/fp4-outlier')
    page.wait_for_selector('.mm-lab [data-plot] rect')
    lost = {}
    for fit in (0, 1):
        page.locator(f'[data-fit="{fit}"]').click()
        for block in (32, 16, 8):
            page.locator(f'[data-block="{block}"]').click()
            for loud in (0, 4, 7):
                slide(page, '[data-loud]', loud)
                healthy(page, f'{width}px fit {fit} block {block} outlier 2^{loud}')
            lost[fit, block] = page.locator('[data-lost]').count()
            assert f'{lost[fit, block]} of 31' in page.locator('[data-stats]').inner_text()
    assert lost[0, 32] > lost[0, 16] > lost[0, 8]
    page.locator('[data-at="20"]').click()
    assert page.locator('[data-at="20"] path').count() == 1, 'clicked bar did not become the outlier'


def check_links(page):
    for start, text, end in [('cache', 'What if the context grows', 'long-context'), ('llm-serving', 'What if the context grows', 'long-context'),
                             ('long-context', 'What can go wrong at 4 bits', 'fp4-outlier'), ('long-context', 'See the same reads', 'gpu-exec'),
                             ('fp4-outlier', 'Where 4-bit caches', 'long-context')]:
        page.goto(URL + '#round/' + start)
        page.wait_for_function("id=>location.hash.endsWith('/'+id)&&!!document.querySelector('.trace')", arg=start)
        # The cache round shows its worked example without a fold.
        page.evaluate("document.querySelectorAll('[data-numbers]').forEach(d=>d.open=true)")
        page.locator('.textbtn', has_text=text).click()
        page.wait_for_function("id=>location.hash==='#round/'+id", arg=end)
    print('Links between the cache, serving, GPU, long-context and 4-bit rounds passed')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=['--disable-gpu'])
        page = browser.new_page(reduced_motion='reduce')
        page.set_default_timeout(6000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('request', lambda r: errors.append(r.url) if r.url.startswith('http') else None)
        page.goto(URL + '#round/long-context')
        page.evaluate('document.fonts.ready')
        check_numbers(page)
        for width in (1440, 390, 320):
            page.set_viewport_size({'width': width, 'height': 900})
            check_context(page, width)
            check_fp4(page, width)
            print(f'{width}px · every design, block size and slider extreme passed')
        check_links(page)
        browser.close()
        assert not errors, errors[:5]
        print('0 browser errors, 0 external requests')

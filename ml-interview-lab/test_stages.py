"""Browser checks for the core-idea animations. Run after build.py with Python Playwright."""
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = Path(__file__).with_name('index.html').resolve().as_uri()

LAYOUT = """() => {
  const bad=[];
  document.querySelectorAll('.stage-core svg[data-side]').forEach((svg,side)=>{
    const box=svg.viewBox.baseVal,m=svg.getScreenCTM();
    const shown=el=>{let o=1;for(let e=el;e!==svg;e=e.parentNode)o*=parseFloat(e.getAttribute('opacity')??1);return o>.3};
    const T=[...svg.querySelectorAll('text')].filter(t=>t.textContent.trim().length>1&&shown(t)).map(t=>{
      const b=t.getBoundingClientRect();
      return {s:t.textContent.trim(),x:(b.x-m.e)/m.a,y:(b.y-m.f)/m.d+3,w:b.width/m.a,h:b.height/m.d-6}});
    T.forEach((a,i)=>{
      if(a.x<-1||a.x+a.w>box.width+1||a.y<-3||a.y+a.h>box.height+3)bad.push('clipped '+side+' '+a.s);
      T.slice(i+1).forEach(b=>{
        const x=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),y=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
        if(x>2&&y>2)bad.push('overlap '+side+' '+a.s+' / '+b.s)})});
    if(/NaN|undefined|Infinity/.test(svg.innerHTML.replace(/>[^<]*NaN[^<]*</g,'><')))bad.push('invalid coordinate '+side);
  });
  const root=document.documentElement;
  if(root.scrollWidth>innerWidth+1)bad.push('page overflows by '+(root.scrollWidth-innerWidth));
  if(document.querySelector('.stage-core .katex-error'))bad.push('katex error');
  if(/\\\\\\(|\\\\\\[/.test(document.querySelector('.stage-core').innerText))bad.push('raw math');
  return bad;
}"""


def check_layout(page, width):
    page.set_viewport_size({'width': width, 'height': 900})
    ids = page.evaluate('Object.keys(scenes)')
    assert set(ids) == set(page.evaluate('rounds.map(r=>r.id)'))
    problems, frames = [], 0
    for qid in ids:
        page.goto(URL + '#round/' + qid)
        page.wait_for_function("id=>location.hash.endsWith('/'+id)&&document.querySelector('.stage-core svg *')", arg=qid)
        for k in range(page.evaluate('id=>scenes[id].beats.length', qid) * 4):
            page.evaluate("t=>document.querySelector('.stage-core').seek(t)", (k + 1) / 4)
            problems += [f'{qid} T={(k + 1) / 4} {p}' for p in page.evaluate(LAYOUT)]
            frames += 1
    assert not problems, '\n'.join(problems[:20])
    print(f'{width}px · {len(ids)} stages, {frames} frames without clipped or colliding labels')


def check_facts(page):
    # Compare what the animations claim with independently known values.
    page.evaluate("""() => {
      const near=(a,b,e,m)=>{if(!(Math.abs(a-b)<=e))throw Error(m+': '+a+' vs '+b)};
      const read=(id,t,s)=>scenes[id].read(t,s)[0];
      const f=scenes.kl.st(4,0), r=scenes.kl.st(4,1);
      near(f[1],Math.sqrt(10),.02,'forward KL sigma'); near(f[0],0,.06,'forward KL mean');
      near(r[0],3,.05,'reverse KL mean'); near(r[2],Math.log(2),.01,'reverse KL loss');
      const rope=[0,3.7,6,12].map(n=>scenes.rope.score(1,n)); rope.forEach(v=>near(v,rope[0],1e-9,'RoPE shift invariance'));
      near(Math.max(...[0,3,6,9].map(n=>scenes.rope.score(0,n)))>1,true,0,'additive score moves');
      near(scenes.eta.read(4,1)[0].startsWith('6 late'),true,0,'P90 leaves 6 of 60 late');
      near(scenes.experiment.count(4,0),10,0,'peeking'); near(scenes.experiment.count(4,1),2,0,'fixed horizon');
      const need=[['flash-attn',5,0,'4.255'],['flash-attn',5,1,'4.255'],
        ['grpo-variants',4,0,'receives zero'],['grpo-variants',4,1,'1/3'],
        ['compress',4,0,'631.54'],['compress',4,1,'387.40'],
        ['self-improve',4,0,'2.08'],['self-improve',4,1,'6.00'],
        ['llm-serving',4,1,'step 13'],['llm-serving',4,0,'step 20'],['spec-decode',3,1,'9 tokens'],['spec-decode',3,0,'2 tokens'],
        ['cache',4,0,'14 of 32'],['cache',4,1,'32 of 32'],['ddp',4,1,'1.5'],['batchnorm',4,1,'8'],['workers',4,1,'2.3']];
      for(const [id,t,s,v] of need)if(!read(id,t,s).includes(v))throw Error(id+' reads '+read(id,t,s));
      const over=scenes.regularization, a=/validation ([\\d.]+)/.exec(over.read(1,0)[0])[1], b=/validation ([\\d.]+)/.exec(over.read(3,0)[0])[1];
      if(!(+b>1.5*+a))throw Error('overfitting run no longer overfits '+a+' '+b);
      const S=scenes.leakage.draw(1.9,1,{}); if(S.includes('4.5'))throw Error('masked decoder shows an answer wire');
    }""")
    print('Numerical claims match reference values')


def check_controls(browser):
    page = browser.new_page(viewport={'width': 1280, 'height': 900})
    page.goto(URL + '#round/kmeans')
    page.wait_for_selector('.stage-core svg text, .stage-core svg circle')
    page.locator('.cs-panels').scroll_into_view_if_needed()
    page.wait_for_function("document.querySelector('.cs-play').textContent.includes('Pause')")  # Plays when seen.
    page.locator('.cs-play').click()
    before = page.locator('svg[data-side="0"]').inner_html()
    page.wait_for_timeout(200)
    assert before == page.locator('svg[data-side="0"]').inner_html(), 'pause did not hold'
    page.locator('[data-beat="2"]').click()
    page.wait_for_function("document.querySelector('.cs-play').textContent.includes('Play')&&document.querySelector('[data-beat=\"2\"]').getAttribute('aria-current')==='step'", timeout=9000)
    page.locator('.cs-full').click()
    size = page.locator('.stage-core').bounding_box()
    assert size['width'] >= 1279 and size['height'] >= 899
    page.keyboard.press('Escape')
    assert not page.locator('.cs-large').count()
    page.locator('[data-mock-toggle]').click()
    page.locator('[data-mock-start]').click()
    assert page.locator('.stage-core').is_hidden() and page.locator('[data-numbers]').is_hidden()
    page.locator('[data-mock-finish]').click()
    assert page.locator('.stage-core').is_visible()
    page.goto(URL + '#round/debug-rmsnorm')
    svg = page.locator('svg[data-side="0"]')
    page.locator('.cs-play').click()
    page.evaluate("document.querySelector('.stage-core').seek(1)")
    before = svg.inner_html()
    svg.press('ArrowRight')
    assert before != svg.inner_html(), 'rotation did nothing'
    page.close()
    print('Autoplay, pause, step, enlarge, mock mode and rotation passed')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=['--disable-gpu'])
        page = browser.new_page(reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: errors.append(r.url) if r.url.startswith('http') else None)
        page.goto(URL)
        page.evaluate('document.fonts.ready')
        check_facts(page)
        for w in (1440, 390, 320):
            check_layout(page, w)
        check_controls(browser)
        browser.close()
        assert not errors, errors[:5]
        print('No external requests or uncaught browser errors')

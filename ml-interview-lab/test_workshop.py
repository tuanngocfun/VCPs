"""Offline checks for architecture decisions, the FlashAttention cost model and GRPO variants."""
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = Path(__file__).with_name('index.html').resolve().as_uri()


def check_cases(page, width):
    page.set_viewport_size(dict(width=width, height=920))
    page.evaluate("""() => {
      const assert=(ok,msg)=>{ if(!ok) throw Error(msg+' at '+innerWidth) };
      const btn=sel=>app.querySelector(sel).click();
      const fixtures={music:[12800,400],grpo:[393216,196608],eta:[84,24],rag:[5376,3328],
        'llm-serving':[120,60.625],'agent-eval':[250,100],compress:[631.54,379.77],'self-improve':[6,2.08]};
      for(const {id,levels} of systems){
        const config=designExperiments[id];
        assert(config,id+' missing lab');
        for(const [i,level] of levels.entries()){
          design(id,i);
          const circles=[...app.querySelectorAll('.c4-number,.c4-node')].map(b=>b.getBoundingClientRect());
          circles.forEach((a,j)=>circles.slice(j+1).forEach((b,k)=>{
            const dx=Math.min(a.right,b.right)-Math.max(a.left,b.left),dy=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
            assert(dx<2||dy<2,id+' C'+(i+1)+' collision '+j+' '+(j+k+1));
          }));
          assert(!app.querySelector('.katex-error'),id+' math');
        }
        btn('.dx-scenario');
        assert(location.hash.endsWith('/test')&&app.querySelector('.c4-workshop').hidden,id+' switch');
        const hint=app.querySelector('.dx-help'),slider=app.querySelector('#dx-load');
        assert(!hint.textContent.trim(),id+' spoiler');
        const x=config.control[4];
        fixtures[id].forEach((v,i)=>assert(Math.abs(config.value(x,i)-v)<.006,id+' estimate '+i));
        for(let i=0;i<3;i++){
          btn('[data-reveal]');
          assert(hint.children.length===i+1,id+' reveal');
        }
        for(const v of [slider.min,slider.max]){
          slider.value=v;
          slider.dispatchEvent(new Event('input'));
          const text=app.querySelector('.dx-lab').innerText;
          assert(!/undefined|NaN|Infinity/.test(text)&&!app.querySelector('.katex-error'),id+' guidance');
          assert(document.documentElement.scrollWidth<=innerWidth+1,id+' page overflow');
          const nums=[...app.querySelectorAll('.dx-row b')];
          nums.forEach((el,i)=>assert(el.textContent.includes(fmtDesign(config.value(+v,i))),id+' readout'));
        }
        btn('[data-restore]');
        assert(!hint.textContent.trim() && +slider.value===x,id+' reset');
        btn('[data-inspect-plan]');
        const [d,n]=config.owner;
        assert(app.querySelector('.c4-packet code').textContent===levels[d].examples[n],id+' drilldown');
      }
    }""")
    print(width, 'px · C4 connectors, scenarios, hints and drilldowns passed')


def check_labs(page, width):
    page.set_viewport_size(dict(width=width, height=920))
    page.goto(URL+'#round/flash-attn')
    page.wait_for_selector('#fa-block')
    page.evaluate("""() => {
      for(const n of [2048,4096,8192,16384]) for(const b of [32,64,128]) for(const w of [1,2,3]){
        app.querySelector('[data-n="'+n+'"]').click();
        for(const [key,val] of [['#fa-block',b],['#fa-bandwidth',w]]){
          const el=app.querySelector(key); el.value=val; el.dispatchEvent(new Event('change'));
        }
        const bytes=512*n*(1+n/b);
        const cost=app.querySelectorAll('#fa-cost b')[1].textContent;
        const msg=app.querySelector('#fa-bars').innerText;
        if(parseFloat(cost)!==+(bytes/w/1e6).toFixed(1) || !msg.includes(b===32?'more':'fewer'))
          throw Error(n+' '+b+' '+w+' '+cost+' '+msg);
        if(document.documentElement.scrollWidth>innerWidth+1)throw Error('Flash overflow');
      }
    }""")
    page.goto(URL+'#round/grpo-variants')
    page.wait_for_selector('#grpo-ratio')
    count=page.evaluate("""() => {
      let n=0;
      const all=s=>[...app.querySelectorAll('#round-lab-slot '+s)];
      for(const tab of all('[data-tab]')){
        tab.click();
        for(const preset of all('[data-preset]')){
          preset.click();
          for(const sign of all('[data-sign]')){
            if(!sign.disabled)sign.click();
            const host=app.querySelector('#round-lab-slot');
            if(host.querySelector('.katex-error') || /NaN|undefined/.test(host.innerText)
               || document.documentElement.scrollWidth>innerWidth+1)
              throw Error('GRPO '+tab.dataset.tab+' '+preset.dataset.preset+' '+innerWidth);
            n++;
          }
        }
      }
      return n;
    }""")
    assert count == 48
    print(width, 'px · 36 traffic estimates and 48 GRPO selections passed')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=['--disable-gpu'])
        page=browser.new_page(reduced_motion='reduce')
        page.set_default_timeout(5000)
        errors=[]
        page.on('pageerror',lambda exc: errors.append(str(exc)))
        page.goto(URL+'#design/compress/0/0/test')
        page.evaluate('document.fonts.ready')
        page.fill('.dx-lab textarea','Compare the smaller student.')
        page.reload()
        assert page.input_value('.dx-lab textarea')=='Compare the smaller student.'
        for width in (1440, 980, 390, 320):
            check_cases(page,width)
            check_labs(page,width)
        assert not errors,errors[:4]
        browser.close()

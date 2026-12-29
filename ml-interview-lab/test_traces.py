"""Browser checks for offline examples. Run after build.py with Python Playwright."""
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = Path(__file__).with_name('index.html').resolve().as_uri()


def check_examples(page, width):
    page.set_viewport_size({"width":width, "height":880})
    count = page.evaluate("""() => {
        const assert = (ok, msg) => { if(!ok) throw Error(msg) };
        const press = (selector) => app.querySelector(selector).click();
        assert(rounds.length === Object.keys(traces).length, 'Trace coverage drifted');
        const plain = s => { const el = document.createElement('p'); el.innerHTML = richText(s); return el.textContent };
        let total = 0;
        for(const q of rounds){
            cleanups.splice(0).forEach(stop=>stop());
            roundView(q);
            const ctx = q.id + ' at ' + innerWidth;
            const fold = app.querySelector('[data-numbers]'); if(fold) fold.open = true;
            const view = app.querySelector('.trace');
            for(const mode of [0,1]){
                press('.trace [data-mode="'+mode+'"]');
                const data=traces[q.id](!!mode);
                assert(data.columns.length===4 && data.rows.length>=2,ctx);
                for(let j=0;j<data.rows.length;j++){
                    const row = data.rows[j];
                    assert(row.cells.length===4 && row.code && row.why,ctx);
                    press('[data-row="'+j+'"]');
                    const active = [...view.querySelectorAll('[data-row][aria-pressed=true] .tx-node')];
                    assert(active.length===4 && active.every((n,i)=>n.textContent===String(row.cells[i])), ctx+' selected values');
                    assert(view.querySelector('.tx-code').textContent===row.code,ctx+' code');
                    assert(view.querySelector('.tx-why').textContent===plain(row.why),ctx+' caption');
                    assert(!/undefined|NaN%/.test(view.innerText),ctx+' invalid display');
                    const overflow = [...view.querySelectorAll('.tx-lane,.tx-heads span,.tx-code,.tx-why,.tx-screen,.tx-inspect')].find(el=>el.scrollWidth>el.clientWidth+2);
                    assert(!overflow,ctx+' overflow '+overflow?.className+' '+overflow?.textContent.slice(0,50));
                    assert(view.getBoundingClientRect().right<=innerWidth+1,ctx+' viewport');
                    total++;
                }
            }
        }
        return total;
    }""")
    print(f"{width}px · {count} row selections passed")


def check_architecture(page):
    count=page.evaluate("""() => {
        let n=0;
        for(const s of systems) for(const [i,level] of s.levels.entries()){
            design(s.id,String(i));
            for(const [j,example] of level.examples.entries()){
                app.querySelector('.c4-sequence [data-step="'+j+'"]').click();
                const card=app.querySelector('.c4-packet code');
                if(!card || card.textContent!==example || card.getBoundingClientRect().right>innerWidth+1) throw Error(s.id+' level '+i+' step '+j);
                n++;
            }
        }
        return n;
    }""")
    print(f"{count} C4 payloads passed")


def check_numbers(page):
    # Independently calculated fixtures for critical boundaries and comparison cases.
    page.evaluate("""() => {
        const cases = [
            ['nucleus',false,['60.0%','40.0%','Dropped','Dropped']],
            ['nucleus',true,['48.4%','32.3%','19.4%','Dropped']],
            ['grpo',false,['A = +1.00','A = −1.00','A = +1.00','A = −1.00']],
            ['grpo',true,Array(4).fill('A = 0')],
            ['agentic-rl',true,['+0.70','0','+0.40','0']],
            ['cache',false,['4 MiB','16 MiB','64 MiB']],
            ['cache',true,['1 MiB','4 MiB','16 MiB']],
            ['debug-transformer',true,['25','30']],
            ['llm-serving',true,['1','4','3']],
            ['ddp',true,['1','2','3']],
            ['rope',false,['0.866','0.866','0']]
        ];
        for (const [id,alt,expected] of cases) {
            const actual=traces[id](alt).rows.map(r=>r.cells[3]);
            if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error(id+' '+actual.join(', '));
        }
    }""")
    print('Numerical fixtures passed')


def check_playback(page):
    page.goto(URL+'#round/cache')
    page.locator('.tx-switch [data-mode="1"]').click()
    page.locator('.tx-controls select').select_option('2100')
    page.locator('.tx-play').click()
    page.wait_for_selector('.tx-lane[data-row="1"][aria-pressed="true"]',timeout=5000)
    page.locator('.tx-play').click()
    assert '4 MiB' in page.locator('.tx-result').inner_text()
    page.locator('.kvol [data-stage="2"]').click()
    canvas = page.locator('.kvol canvas')
    assert '4 MiB' in canvas.get_attribute('aria-label')
    prev = canvas.evaluate('el=>el.toDataURL()')
    canvas.press('ArrowRight')
    assert prev != canvas.evaluate('el=>el.toDataURL()')
    page.locator('.tx-play').click()
    page.locator('[data-mock-toggle]').click()
    page.locator('[data-mock-start]').click()
    assert page.locator('.trace').is_hidden()
    page.locator('[data-mock-finish]').click()
    assert page.locator('.trace').is_visible()
    assert not page.locator('.tx-running').count()
    page.locator('[data-practise]').click()
    assert page.locator('.round-walkthrough').evaluate('el=>el===document.activeElement')
    print('Playback, 3D rotation, mock timer and exercise navigation passed')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=['--disable-gpu'])
        page=browser.new_page(reduced_motion='reduce')
        errors=[]
        page.on('pageerror',lambda ex: errors.append(str(ex)))
        page.on('request',lambda req: errors.append(req.url) if req.url.startswith('http') else None)
        page.goto(URL)
        page.evaluate('document.fonts.ready')
        for w in (1440,390,320):
            check_examples(page,w)
            check_architecture(page)
        check_numbers(page)
        check_playback(page)
        browser.close()
        assert not errors,errors[:5]
        print('No external requests or uncaught browser errors')

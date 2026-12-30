"""Offline checks for the interactive system design parts map. Run after build.py."""
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = Path(__file__).with_name('index.html').resolve().as_uri()


def check_navigation(page, width):
    page.set_viewport_size(dict(width=width, height=900))
    page.goto(URL + '#design')
    page.wait_for_selector('.pm .pm-active')
    assert page.locator('.c4-workshop').is_hidden()
    assert page.locator('.pm-scopes [data-scope="2"]').get_attribute('aria-pressed') == 'true'
    page.click('[data-choose]')
    page.click('[data-case="llm-serving"]')
    page.wait_for_selector('[data-case="llm-serving"][aria-pressed=true]', state='attached')
    search = page.locator('.pm-find input')
    search.fill('no-such-operation-123')
    assert page.locator('.pm-results p').is_visible()
    search.press('Escape')
    assert not search.input_value() and page.locator('.pm-results').is_hidden()
    search.fill('r44')
    assert page.locator('[data-find]').count() > 1
    search.fill('  FIND WARM WORKERS  ')
    search.press('Enter')
    assert page.locator('.pm-response b').inner_text() == 'Find warm workers'
    assert page.url.endswith('#design/llm-serving/1/0/parts/0/1')
    page.reload()
    page.wait_for_selector('.pm-active [data-op="1"][aria-pressed=true]')
    assert 'pf83' in page.locator('[data-inspect="1"] code').inner_text()
    page.click('[data-pm-next]')
    assert page.locator('[data-pm-next]').is_disabled()
    page.click('[data-pm-back]')
    assert page.locator('.pm-response b').inner_text() == 'Find warm workers'
    page.click('[data-inspect="0"]')
    assert page.locator('[data-pm-back]').is_disabled()
    page.click('[data-pm-play]')
    assert 'Pause' in page.locator('[data-pm-play]').inner_text()
    page.click('[data-pm-play]')
    assert 'Play' in page.locator('[data-pm-play]').inner_text()

    search.fill('stale mapping')
    page.click('.pm-results button')
    assert page.url.endswith('#design/llm-serving/3/1/parts/2/2/fault')
    page.click('[data-diagnose]')
    page.reload()
    page.wait_for_selector('[data-fault][aria-pressed=true]')
    assert page.locator('.pm-response b').inner_text() == 'Stale mapping'
    assert 'Retry the lookup' not in page.locator('.pm-response').inner_text()
    page.click('[data-fault]')
    assert page.url.endswith('/parts/2/2')
    page.click('.pm-links [data-packet="1"]')
    assert page.url.endswith('#design/llm-serving/3/1')
    assert 'first_miss=64' in page.locator('.c4-packet code').inner_text()
    page.click('.c4-inspect [data-inside]')
    assert page.url.endswith('/parts/2/0')
    assert 'PrefixHashCache' in page.locator('.pm-top h3').inner_text()

    page.goto(URL + '#design/music/2/0')
    page.wait_for_selector('.c4-workshop')
    assert page.locator('.pm').is_hidden()
    page.click('.c4-node[data-node="3"]')
    page.click('.c4-inspect [data-inside="3"]')
    assert page.locator('.pm-active [data-op="0"]').get_attribute('aria-pressed') == 'true'
    page.click('.pm-foot [data-scope="3"]')
    assert page.locator('.pm-scopes [data-scope="3"]').get_attribute('aria-pressed') == 'true'
    page.click('.pm-scopes [data-scope="2"]')
    assert page.locator('.pm-active .pm-name').get_attribute('data-pick') == '3'
    page.click('[data-view="flow"]')
    assert page.locator('.c4-workshop').is_visible()
    print(width, 'px · search, share links, recovery, operation controls and C4 navigation passed')


def check_parts(page, width):
    page.set_viewport_size(dict(width=width, height=900))
    # Run the exhaustive checks in the browser so every redraw can be inspected
    # before moving on. The navigation check above uses real pointer and keyboard input.
    counts = page.evaluate("""() => {
      const one = s => app.querySelector(s), all = s => [...app.querySelectorAll(s)];
      const click = s => one(s).click();
      const text = s => one(s).textContent;
      const plain = s => {
        const box = document.createElement('div');
        box.innerHTML = richText(s);
        return box.textContent;
      };
      let context = '', operations = 0, failures = 0, packets = 0;
      const check = (ok, msg) => {
        if (!ok) throw Error(context + ' at ' + innerWidth + 'px · ' + msg);
      };
      const layout = () => {
        check(document.documentElement.scrollWidth <= innerWidth + 1, 'page overflow');
        check(!one('.pm .katex-error'), 'math error');
      };
      for (const {id, levels} of systems) {
        design(id);
        for (let d = 1; d <= 3; d++) {
          const view = levels[d];
          context = id + ' C' + (d + 1);
          click('.pm-scopes [data-scope="'+d+'"]');
          check(one('.pm-scopes [aria-pressed=true] b').textContent === view.scope, 'scope');
          check(all('.pm-unit').length === 5 && all('[data-op]').length === 15, 'operation count');
          check(all('.pm-edges [data-packet]').length === view.edges.length, 'connector count');
          for (const [i, {name, parts}] of view.nodes.entries()) {
            context = id + ' C' + (d + 1) + ' ' + name;
            const {input, steps, fault:[at, problem, actual, response]} = parts;
            const pick = '[data-pick="'+i+'"]';
            const normal = k => {
              const [op, value, explanation] = steps[k];
              check(one(pick+'[data-op="'+k+'"][aria-pressed=true]'), 'selected op '+k);
              check(text('.pm-pipeline [aria-pressed=true] code') === value, 'value '+k);
              check(text('.pm-response b') === op, 'operation '+k);
              check(text('.pm-response').includes(plain(explanation)), 'explanation '+k);
              check(!one('.pm-error,.pm-skipped,[data-diagnose]'), 'stale failure state');
              check(one('[data-pm-back]').disabled === (k===0), 'back state');
              check(one('[data-pm-next]').disabled === (k===2), 'next state');
              layout();
            };
            for (let k = 0; k < 3; k++) {
              click(pick+'[data-op="'+k+'"]');
              normal(k);
              operations++;
            }
            check(text('.pm-top h3').includes(name), 'node title');
            check(text('.pm-pipeline code') === input, 'input');
            const connected = view.edges.flatMap(([a,b],j)=> a===i || b===i ? [j] : []);
            const links = all('.pm-links [data-packet]');
            check(links.length === connected.length, 'connected messages');
            for (const j of connected) {
              const target = '[data-packet="'+j+'"]';
              check(one('.pm-edges .pm-related'+target), 'missing highlighted edge '+j);
              check(text('.pm-links '+target+' code') === view.examples[j], 'wrong packet '+j);
            }

            click('[data-fault]');
            check(text('.pm-response b') === problem, 'failed operation');
            check(one(pick+'[data-op="'+at+'"].pm-error'), 'fault indicator');
            check(all('[data-inspect]:disabled').length === 3, 'failure must pause pipeline');
            const values = all('.pm-pipeline button code').map(el=>el.textContent);
            steps.forEach((step,k) => check(values[k] === (k<at ? step[1] : k===at ? actual : 'Skipped'),
              'fault output '+k));
            const answer = plain(response);
            check(!text('.pm-response').includes(answer), 'answer disclosed');
            click('[data-diagnose]');
            check(text('.pm-response').includes(answer), 'answer missing');
            layout();
            click('[data-diagnose]');
            check(!text('.pm-response').includes(answer), 'answer not hidden');
            click('[data-fault]');
            normal(at);
            failures++;
          }

          // Every displayed arrow must open the correct packet, including return edges.
          for (const [j, [a,b,title]] of view.edges.entries()) {
            context = id + ' C' + (d + 1) + ' ' + title;
            const route = '.pm-edges [data-packet="'+j+'"]';
            check(one(route).dataset.route === a+','+b, 'arrow endpoints');
            click(route);
            check(!one('.c4-workshop').hidden && one('.pm').hidden, 'flow visibility');
            check(text('.c4-inspect h3') === title, 'flow label');
            check(text('.c4-packet code') === view.examples[j], 'packet opened');
            click('.c4-inspect [data-inside]');
            check(!one('.pm').hidden && text('.pm-top h3').includes(view.nodes[b].name), 'destination');
            packets++;
          }
        }
      }
      return [systems.length, operations, failures, packets];
    }""")
    assert counts[:3] == [8, 360, 120], counts
    print(width, 'px · 360 operations, 120 failures and', counts[3], 'C4 messages passed')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=['--disable-gpu'])
        errors = []
        for width in (1440, 390, 320):
            page = browser.new_page(reduced_motion='reduce')
            page.set_default_timeout(5000)
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('request', lambda r: errors.append(r.url) if r.url.startswith('http') else None)
            page.goto(URL)
            page.evaluate('document.fonts.ready')
            check_navigation(page, width)
            check_parts(page, width)
            page.close()
        browser.close()
        assert not errors, errors[:5]

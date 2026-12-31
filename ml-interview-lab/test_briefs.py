"""Check every practice brief and exercise the coding workflow in Chromium."""
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = Path(__file__).with_name("index.html").resolve().as_uri()


def check_briefs(page, width):
    page.set_viewport_size({"width": width, "height": 860})
    counts = page.evaluate(r"""() => {
      let coding = 0;
      for (const q of rounds) {
        cleanups.splice(0).forEach(stop => stop());
        roundView(q);
        const get = sel => app.querySelector(sel);
        const check = (ok,msg) => { if(!ok) throw Error(q.id+' at '+innerWidth+': '+msg); };
        check(get('.round-scenario-text').innerText.trim(), 'scenario');
        check(get('.round-prompt-text').innerText.trim(), 'prompt');
        check(get('#qb-start').innerText.trim(), 'first move');
        check(!get('.round-brief .katex-error,.round-header .katex-error'), 'math');
        check(!/\\\(|\\\[|undefined/.test(get('.round-brief').innerText), 'unrendered content');
        check(get('[data-stage]:not([hidden]),[data-trace]:not([hidden])'), 'animation');
        check(get('.round-task-box p').innerText.trim(), 'stage task');
        for (const el of app.querySelectorAll('.round-brief,.qb-io pre,.qb-buttons,.qb-workspace,.qb-lead,.qb-concept,.round-step-tab,.qb-editor')) {
          check(el.scrollWidth <= el.clientWidth + 2, el.className+' overflow '+el.scrollWidth+'/'+el.clientWidth);
          check(el.getBoundingClientRect().right <= innerWidth+1, el.className+' right edge');
        }
        if(q.category !== 'Coding') {
          check(get('.qb-concept') && !get('#qb-code'), 'non-coding layout');
          continue;
        }
        coding++;
        check(get('.round-brief + .round-walkthrough'), 'practice order');
        check(get('#qb-code').value === q.brief.starter, 'starter');
        check(get('.qb-io pre').textContent === q.brief.example.input, 'input');
        check(get('.qb-io + .qb-io pre').textContent === q.brief.example.output, 'output');
        check(!get('.qb-example details').open, 'example answer visible early');
        check(!get('.qb-feedback').textContent, 'warm-up visible early');
        const choices = app.querySelectorAll('[data-check]');
        check(choices.length === 3, 'choices');
        choices.forEach((option,i)=>{
          option.click();
          const feedback=get('.qb-feedback');
          check(feedback.dataset.right === String(i === q.brief.check.correct), 'grading');
          check(feedback.innerText.includes(q.brief.check.feedback[i]), 'explanation');
          check(app.querySelectorAll('[data-check][aria-pressed=true]').length === 1, 'selection');
        });
        check(!get('.round-hints-list, [data-code-content]'), 'answers visible early');
      }
      return [rounds.length,coding];
    }""")
    assert counts[1] >= 8
    print(f"{width}px · {counts[0]} round briefs and {counts[1]} coding warm-ups passed")


def check_workspace(page, width):
    page.set_viewport_size({"width": width, "height": 840})
    page.goto(URL + "#round/debug-transformer")
    find = page.locator
    find('.qb-example summary').click()
    assert find('.qb-example details p').is_visible()
    find('[data-brief-watch]').click()
    assert page.evaluate("document.activeElement.matches('[data-stage],[data-trace]')")
    find('.cs-full').click()
    find('.qb-resume').click()
    assert not page.evaluate("document.documentElement.classList.contains('cs-lock')")
    assert page.evaluate("document.activeElement.matches('.round-walkthrough')")
    find('[data-back-question]').click()
    find('[data-brief-practice]').click()
    assert page.evaluate("document.activeElement.matches('.round-walkthrough')")
    editor = find('#qb-code')
    original = editor.input_value()
    editor.fill('def test():')
    editor.press('Enter')
    assert editor.input_value() == 'def test():\n    '
    draft = '# </textarea><b id="draft-tag">test</b>\n' + original
    editor.fill(draft)
    find('#round-stage-notes').fill('Compare the prefix with a full pass')
    find('[data-ask-stage]').click()
    assert find('[data-dialogue]').is_visible()
    find('[data-reveal-hint]').click()
    assert find('.round-hints-list li').count() == 1
    find('[data-next-stage]').click()
    assert page.evaluate("document.activeElement.id") == 'round-tab-1'
    assert editor.input_value() == draft
    assert not find('#round-stage-notes').input_value()
    assert 'five keys' in find('#round-stage-notes').get_attribute('placeholder')
    assert 'stage 2' in find('.qb-resume').inner_text()
    page.reload()
    assert editor.input_value() == draft and not find('#draft-tag').count()
    assert 'Query 3 -> 25' in page.evaluate("buildLatexDoc()")
    assert find('[data-stage-tab="1"]').get_attribute('aria-selected') == 'true'
    assert find('.qb-editor details pre').text_content() == original
    find('[data-prev-stage]').click()
    assert find('#round-stage-notes').input_value().startswith('Compare')
    find('[data-mock-toggle]').click()
    find('[data-mock-start]').click()
    for sel in ('.qb-think', '.qb-example details', '.qb-lead', '[data-stage]',
                '[data-trace]', '.round-lab-slot', '.round-solution', '.qb-links'):
        assert find(sel).is_hidden(), sel
    assert editor.is_visible() and find('.qb-example').is_visible()
    find('[data-reveal-hint]').click()
    assert find('[data-confirm-mock-hint]').is_visible()
    find('[data-mock-finish]').click()
    assert find('.qb-think').is_visible() and find('.round-lab-slot').is_visible()
    page.goto(URL + '#round/nucleus')
    page.wait_for_function("document.querySelector('#qb-code')?.value.includes('def nucleus(')")
    assert not editor.input_value().startswith('# </textarea>')
    page.goto(URL + '#bank')
    find('#results .qrow').first.wait_for()
    find('.filters input').fill('smaller ID')
    assert find('.qb-preview b').all_text_contents() == ['Top-p sampling']
    assert not page.evaluate('document.documentElement.scrollWidth>innerWidth')
    print(f"{width}px · editor, saved drafts, staged hints, mock mode and search passed")


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=['--disable-gpu'])
        errors = []
        for width in (1440, 390, 320):
            page = browser.new_page(reduced_motion='reduce')
            page.set_default_timeout(5000)
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(URL + '#round/nucleus')
            page.evaluate("document.fonts.ready")
            check_briefs(page, width)
            check_workspace(page, width)
            page.close()
        browser.close()
        assert not errors, errors

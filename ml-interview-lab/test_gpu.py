"""Playwright checks for the GPU Execution View (H100 SXM5), scene and trace. Run after build.py."""
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = Path(__file__).with_name('index.html').resolve().as_uri()

SVG_LAYOUT_CHECK = """(selector) => {
  const bad = [];
  document.querySelectorAll(selector).forEach((svg, idx) => {
    const box = svg.viewBox.baseVal;
    const rect = svg.getBoundingClientRect();
    if (!box || !box.width || !box.height) {
      bad.push('missing viewBox on svg ' + idx);
      return;
    }
    if (rect.width < 100 || rect.height < 100) {
      bad.push(`collapsed svg ${idx}: ${rect.width.toFixed(0)}x${rect.height.toFixed(0)}`);
    }
    const expectedH = rect.width * (box.height / box.width);
    if (Math.abs(rect.height - expectedH) > 4) {
      bad.push(`aspect/clip bug on svg ${idx}: got ${rect.height.toFixed(1)} expected ${expectedH.toFixed(1)}`);
    }
    const m = svg.getScreenCTM();
    if (!m) return;
    const shown = el => {
      let o = 1;
      for (let e = el; e && e !== svg; e = e.parentNode) {
        const a = e.getAttribute && e.getAttribute('opacity');
        if (a !== null) o *= parseFloat(a);
      }
      return o > 0.3;
    };
    const texts = [...svg.querySelectorAll('text')]
      .filter(el => el.textContent.trim().length > 0 && shown(el))
      .map(el => {
        const b = el.getBoundingClientRect();
        return {
          s: el.textContent.trim(),
          x: (b.x - m.e) / m.a,
          y: (b.y - m.f) / m.d + 2,
          w: b.width / m.a,
          h: Math.max(1, b.height / m.d - 4)
        };
      });
    texts.forEach((a, i) => {
      if (a.x < -2 || a.x + a.w > box.width + 2 || a.y < -3 || a.y + a.h > box.height + 3) {
        bad.push(`clipped svg ${idx} "${a.s}" [${a.x.toFixed(1)},${a.y.toFixed(1)},${(a.x+a.w).toFixed(1)},${(a.y+a.h).toFixed(1)}]`);
      }
      texts.slice(i + 1).forEach(b => {
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 2 && oy > 2) {
          bad.push(`overlap svg ${idx} "${a.s}" / "${b.s}" (${ox.toFixed(1)}x${oy.toFixed(1)})`);
        }
      });
    });
    if (/NaN|undefined|Infinity/.test(svg.innerHTML)) {
      bad.push('invalid coordinate in svg ' + idx);
    }
  });
  return bad;
}"""


def check_canonical_model(page):
    page.evaluate("""() => {
      const near = (a, b, tol, msg) => {
        if (!(Math.abs(a - b) <= tol)) throw Error(`${msg}: got ${a}, expected ${b} (±${tol})`);
      };
      const eq = (a, b, msg) => {
        if (a !== b) throw Error(`${msg}: got ${a}, expected ${b}`);
      };
      const { SPEC, kernel, occupancy } = gpuModel;

      // H100 SXM5 published spec checks
      eq(SPEC.sms, 132, 'SMs');
      eq(SPEC.warpSize, 32, 'warp size');
      eq(SPEC.maxWarpsPerSM, 64, 'max warps/SM');
      eq(SPEC.maxThreadsPerSM, 2048, 'max threads/SM');
      eq(SPEC.maxBlocksPerSM, 32, 'max blocks/SM');
      eq(SPEC.maxThreadsPerBlock, 1024, 'max threads/block');
      eq(SPEC.regsPerSM, 65536, 'regs/SM');
      eq(SPEC.maxRegsPerThread, 255, 'max regs/thread');
      eq(SPEC.l1SharedKB, 256, 'L1+shared KB');
      eq(SPEC.maxSmemPerSMKB, 228, 'max shared KB');
      eq(SPEC.l2MB, 50, 'L2 MB');
      eq(SPEC.hbmGB, 80, 'HBM GB');
      near(SPEC.hbmTBps, 3.35, 1e-9, 'HBM TB/s');
      eq(SPEC.bf16Tflops, 989, 'BF16 TFLOP/s');
      eq(SPEC.nvlinkGBpsBidir, 900, 'NVLink 4 GB/s');
      eq(SPEC.pcieGBpsDir, 64, 'PCIe Gen5 x16 GB/s');
      near(SPEC.ridge, 989 / 3.35, 1e-6, 'ridge point');
      near(SPEC.ridge, 295.2239, 0.01, 'ridge ≈ 295');

      // 8B BF16 decode GEMV
      const d1 = kernel('decode', { batch: 1 });
      near(d1.intensity, 1.0, 1e-6, 'decode B=1 intensity');
      near(d1.timeFloorMs, 4.7761, 0.01, 'decode B=1 floor ms');
      near(d1.tokPerSec, 209.375, 0.5, 'decode B=1 tok/s');
      eq(d1.bound, 'memory', 'decode B=1 bound');
      near(d1.attainableTflops, 3.35, 1e-6, 'decode B=1 TFLOP/s');

      const d295 = kernel('decode', { batch: 295 });
      near(d295.intensity, 295, 1e-6, 'decode B=295 intensity');
      eq(d295.bound, 'memory', 'decode B=295 just below 295.22 ridge');
      const d296 = kernel('decode', { batch: 296 });
      eq(d296.bound, 'compute', 'decode B=296 above ridge');
      near(d296.attainableTflops, 989, 1e-6, 'decode B=296 peak');

      // Each chat reads its own cache: 2 x 32 layers x 8 KV heads x 128 x 2 bytes per token
      const long = kernel('decode', { batch: 100000, context: 4096 });
      const kv = 131072 * 4096;
      near(long.ceiling, (16e9 + 4 * kv) / kv, 1e-6, '4K intensity ceiling');
      if (!(long.intensity < long.ceiling && long.ceiling < SPEC.ridge)) throw Error('4K decode must stay under the ridge');
      eq(long.bound, 'memory', '4K decode at any batch');
      eq(kernel('decode', { batch: 1, context: 4096 }).maxChats, 119, 'chats of 4K that fit');
      eq(kernel('decode', { batch: 100000, context: 128 }).bound, 'compute', 'short cache can still cross');
      near(kernel('decode', { batch: 1, context: 4096, check: 10 }).intensity,
        10 * kernel('decode', { batch: 1, context: 4096 }).intensity, 1e-6, 'drafted tokens share both reads');

      // Prefill 2,048 tokens (8B BF16)
      const pf = kernel('prefill');
      near(pf.flops, 32.768e12, 1e9, 'prefill 2048 FLOPs');
      near(pf.timeFloorMs, 33.132, 0.05, 'prefill 2048 time floor ms');
      eq(pf.bound, 'compute', 'prefill bound');

      // GEMM 4096^3 (BF16)
      const gm = kernel('gemm');
      near(gm.flops, 2 * 4096 ** 3, 1, 'GEMM 4096^3 FLOPs');
      near(gm.bytes, 3 * 4096 * 4096 * 2, 1, 'GEMM 4096^3 bytes');
      near(gm.bytes / 1e6, 100.663, 0.05, 'GEMM 4096^3 MB');
      near(gm.intensity, 1365.333, 0.1, 'GEMM 4096^3 intensity');
      near(gm.timeFloorMs, 0.13897, 0.001, 'GEMM 4096^3 time floor ms');
      eq(gm.bound, 'compute', 'GEMM bound');

      // RMSNorm
      const rn = kernel('rmsnorm');
      if (!(rn.intensity < 1)) throw Error('RMSNorm intensity should be < 1, got ' + rn.intensity);
      eq(rn.bound, 'memory', 'RMSNorm bound');

      // Attention N=8192 d=128 naive vs tiled
      const an = kernel('attn-naive');
      const af = kernel('attn-flash');
      near(an.mib, 520, 1e-6, 'Naive attention MiB');
      near(af.mib, 260, 1e-6, 'Tiled attention MiB');
      near(af.intensity / an.intensity, 2.0, 1e-6, 'Tiled doubles intensity');

      // Occupancy canonical cases
      const o1 = occupancy(256, 64, 48);
      eq(o1.activeBlocks, 4, '256x64+48KB blocks');
      eq(o1.activeWarps, 32, '256x64+48KB warps');
      near(o1.occupancyPct, 50, 1e-6, '256x64+48KB occupancy');

      const o2 = occupancy(256, 32, 48);
      eq(o2.activeBlocks, 4, '256x32+48KB blocks still 4');
      eq(o2.activeWarps, 32, '256x32+48KB warps still 32');
      near(o2.occupancyPct, 50, 1e-6, '256x32+48KB occupancy still 50%');
      if (!o2.limiterText.toLowerCase().includes('shared')) {
        throw Error('Expected shared memory limiter, got ' + o2.limiterText);
      }

      const o3 = occupancy(256, 32, 16);
      eq(o3.activeBlocks, 8, '100% occ blocks');
      near(o3.occupancyPct, 100, 1e-6, '100% occ');

      const o4 = occupancy(32, 16, 0);
      eq(o4.activeBlocks, 32, 'max blocks/SM cap');
      eq(o4.activeWarps, 32, 'max blocks/SM warps');
    }""")
    print('Canonical H100 SXM5 model numbers verified')


def check_viewport(page, width, height):
    page.set_viewport_size({'width': width, 'height': height})
    page.goto(URL + '#round/gpu-exec')
    page.wait_for_selector('.gx-lab .gx-svg-roof circle')

    # Verify core-idea stage & trace are rendered cleanly too
    stage_bad = page.evaluate(SVG_LAYOUT_CHECK, '.stage-core svg[data-side]')
    assert not stage_bad, f'{width}px stage SVG issues: {stage_bad}'

    # Click every kernel preset and check SVG layout, KaTeX, overflow
    presets = page.evaluate('gpuModel.PRESET_IDS')
    for pid in presets:
        page.locator(f'.gx-preset[data-gx-kernel="{pid}"]').click()
        bad = page.evaluate(SVG_LAYOUT_CHECK, '.gx-lab .gx-svg')
        assert not bad, f'{width}px preset={pid} SVG issues: {bad}'
        overflow = page.evaluate('document.documentElement.scrollWidth - innerWidth')
        assert overflow <= 1, f'{width}px preset={pid} horizontal overflow {overflow}px'
        katex_err = page.locator('.katex-error').count()
        assert katex_err == 0, f'{width}px preset={pid} katex errors: {katex_err}'
        raw_math = page.evaluate(r"/\\\(|\\\[/.test(document.querySelector('#content').innerText)")
        assert not raw_math, f'{width}px preset={pid} raw LaTeX leaked'

    # Test Decode batch slider & quick chips across range 1..512
    page.locator('.gx-preset[data-gx-kernel="decode"]').click()
    for b in (1, 64, 295, 512):
        page.locator('#gx-batch').evaluate('(el, v) => { el.value = v; el.dispatchEvent(new Event("input")); }', str(b))
        bad = page.evaluate(SVG_LAYOUT_CHECK, '.gx-lab .gx-svg')
        assert not bad, f'{width}px batch={b} SVG issues: {bad}'
        kpis = page.locator('[data-gx-kpis]').inner_text()
        if b == 1:
            assert '4.78 ms' in kpis and '209' in kpis, f'Expected 4.78 ms / 209 tok/s at B=1, got: {kpis}'
        elif b == 295:
            mem_note = page.locator('[data-gx-mem-note]').inner_text()
            assert '295 < 295' not in mem_note and '295.2' in mem_note, f'Unexpected B=295 copy: {mem_note}'
        elif b == 512:
            assert 'Compute-bound' in kpis and '989' in kpis, f'Expected Compute-bound / 989 at B=512, got: {kpis}'

    # Click roofline comparison table row directly
    page.locator('[data-gx-row="prefill"]').click()
    assert page.locator('.gx-preset[data-gx-kernel="prefill"]').get_attribute('aria-pressed') == 'true'
    assert page.evaluate('document.documentElement.scrollWidth - innerWidth') <= 1

    # Test occupancy presets and sliders
    occ_cases = [
        (256, 64, 48, '50%', '32/64'),
        (256, 32, 48, '50%', 'Shared mem'),
        (256, 128, 112, '25%', '16/64'),
        (256, 32, 16, '100%', '64/64'),
        (1024, 64, 0, '50%', '32/64')
    ]
    for thr, reg, sm, pct, token in occ_cases:
        page.locator('#gx-threads').evaluate('(el, v) => { el.value = v; el.dispatchEvent(new Event("input")); }', str(thr))
        page.locator('#gx-regs').evaluate('(el, v) => { el.value = v; el.dispatchEvent(new Event("input")); }', str(reg))
        page.locator('#gx-smem').evaluate('(el, v) => { el.value = v; el.dispatchEvent(new Event("input")); }', str(sm))
        occ_text = page.locator('.gx-occ').inner_text()
        assert pct in occ_text and token in occ_text, f'{width}px occ({thr},{reg},{sm}) missing {pct}/{token} in: {occ_text}'
        bad = page.evaluate(SVG_LAYOUT_CHECK, '.gx-lab .gx-svg')
        assert not bad, f'{width}px occ({thr},{reg},{sm}) SVG issues: {bad}'

    # Click occupancy quick preset buttons
    for btn in page.locator('[data-gx-occ]').all():
        btn.click()

    # Test Step, Play/Pause, Reset
    page.locator('[data-gx-step]').click()
    assert 'Cycle 1' in page.locator('[data-gx-cycle]').inner_text()
    page.locator('[data-gx-reset]').click()
    assert 'Cycle 0' in page.locator('[data-gx-cycle]').inner_text()

    # Click roofline SVG dot directly
    page.locator('.gx-svg-roof [data-gx-dot="gemm"]').click()
    assert page.locator('.gx-preset[data-gx-kernel="gemm"]').get_attribute('aria-pressed') == 'true'
    assert '1,365' in page.locator('[data-gx-kpis]').inner_text()

    # Open details disclosure and verify no katex errors or overflow
    page.locator('.gx-summary').click()
    assert page.locator('.katex-error').count() == 0
    assert page.evaluate('document.documentElement.scrollWidth - innerWidth') <= 1

    print(f'{width}x{height} · all presets, sliders, SVGs, KaTeX and overflow checks passed')


def check_links(page):
    page.set_viewport_size({'width': 1440, 'height': 900})
    page.goto(URL + '#round/gpu-exec')
    page.wait_for_selector('[data-gx-go="round/flash-attn"]')
    page.locator('[data-gx-go="round/flash-attn"]').click()
    page.wait_for_function(
        "() => location.hash === '#round/flash-attn' && !!document.querySelector('#fa-block')"
    )
    page.evaluate("() => { const d = document.querySelector('[data-numbers]'); if (d) d.open = true; }")
    page.locator('.tx-bottom .textbtn', has_text='Open the GPU execution view').click()
    page.wait_for_function(
        "() => location.hash === '#round/gpu-exec' && !!document.querySelector('.gx-lab')"
    )
    page.locator('[data-gx-go="round/llm-serving"]').click()
    page.wait_for_function(
        "() => location.hash === '#round/llm-serving' && !document.querySelector('.gx-lab') && !!document.querySelector('[data-numbers]')"
    )
    page.evaluate("() => { const d = document.querySelector('[data-numbers]'); if (d) d.open = true; }")
    page.locator('.tx-bottom .textbtn', has_text='Open the GPU execution view').click()
    page.wait_for_function(
        "() => location.hash === '#round/gpu-exec' && !!document.querySelector('.gx-lab')"
    )
    print('Deep links and cross-links between gpu-exec, flash-attn and llm-serving passed')


def check_playback(browser):
    page = browser.new_page(viewport={'width': 1280, 'height': 900})
    page.goto(URL + '#round/gpu-exec')
    page.wait_for_selector('[data-gx-play]')
    page.locator('[data-gx-play]').click()
    page.wait_for_function("() => document.querySelector('[data-gx-play]').textContent.includes('Pause')")
    page.wait_for_function("() => document.querySelector('[data-gx-cycle]').textContent !== 'Cycle 0'", timeout=4000)
    page.locator('[data-gx-play]').click()
    page.wait_for_function("() => document.querySelector('[data-gx-play]').textContent.includes('Play')")
    frozen = page.locator('[data-gx-cycle]').inner_text()
    page.wait_for_timeout(950)
    assert page.locator('[data-gx-cycle]').inner_text() == frozen, 'Pause did not stop GPU clock'
    page.close()
    print('Play/Pause clock verified')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=['--disable-gpu'])
        page = browser.new_page(reduced_motion='reduce')
        page.set_default_timeout(6000)
        errors = []
        page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
        page.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
        page.on('request', lambda r: errors.append('net: ' + r.url) if r.url.startswith('http') else None)

        page.goto(URL + '#round/gpu-exec')
        page.evaluate('document.fonts.ready')
        check_canonical_model(page)
        check_viewport(page, 1440, 900)
        check_viewport(page, 390, 844)
        check_links(page)
        check_playback(browser)

        browser.close()
        assert not errors, errors[:6]
        print('0 console errors, 0 page errors, 0 external requests')

(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const input = $('#writing');
  let arm, cue, count, timer, deadline;

  function screen(id) {
    for (const section of document.querySelectorAll('section')) {
      section.hidden = section.id !== id;
    }
    $('#pass').hidden = id !== 'speak' && id !== 'ready';
    $('#' + id + ' h2').focus();
  }

  function erase() {
    clearInterval(timer);
    $('#operator h2').textContent = 'Prepare one trial';
    arm = cue = deadline = count = null;
    input.value = $('#words').textContent = $('#cue').textContent = '';
    $('#time').textContent = $('#counts').textContent = '';
    $('#break').disabled = true;
    screen('operator');
  }

  for (const button of document.querySelectorAll('[data-arm]')) {
    button.onclick = () => {
      arm = button.dataset.arm;
      screen('draft');
    };
  }

  input.oninput = () => {
    const words = ThreadCue.count(input.value);
    $('#words').textContent = words + ' words';
    $('#break').disabled = words < 24 || words > 40;
  };

  function tick() {
    const remaining = deadline - performance.now();
    if (remaining < -30000) report(true);
    else if (remaining > 0) $('#left').textContent = Math.ceil(remaining / 1000) + ' seconds left';
    else if (!$('#switch').hidden) screen('ready');
  }

  $('#break').onclick = () => {
    count = ThreadCue.count(input.value);
    cue = ThreadTrial.displayCue(input.value, arm);
    input.value = '';
    screen('switch');
    deadline = performance.now() + 60000;
    timer = setInterval(tick, 100);
    tick();
  };

  $('#reveal').onclick = () => {
    if (performance.now() - deadline > 30000) return report(true);
    $('#cue').textContent = cue || 'Continue from memory.';
    screen('speak');
  };

  function report(passed) {
    clearInterval(timer);
    const duration = performance.now() - deadline;
    const expired = duration > 30000;
    const elapsed = Math.round(duration);
    const shown = $('#speak').hidden ? 0 : ThreadCue.count(cue);
    const unrevealed = $('#speak').hidden;
    $('#cue').textContent = '';
    cue = null;
    deadline = null;
    $('#counts').textContent = 'Assigned ' + arm + ' · Source ' + count + ' · Shown ' + shown;
    $('#time').textContent = (passed || expired) ? 'No response. Leave latency blank.' :
      elapsed + ' ms' + (elapsed > 15000 ? ' · Late' : ' · Within 15 seconds');
    if (expired) $('#time').textContent += ' Time limit reached.';
    if (unrevealed) $('#time').textContent += expired ? ' Screen unopened.' : ' Screen declined before reveal.';
    screen('report');
  }
  $('#finish').onclick = () => report(false);
  $('#pass').onclick = () => report(true);
  $('#clear').onclick = erase;
  window.addEventListener('pagehide', erase);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && deadline !== null) {
      erase();
      $('#operator h2').textContent = 'Timing interrupted. Trial erased.';
    }
  });
})();

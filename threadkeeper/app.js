(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const all = selector => document.querySelectorAll(selector);
  const examples = [
    'Our campus library is empty after six. What if every book came with a packet of seeds? My idea for the seed exchange is',
    'The last bus leaves before the evening class ends. Several classmates cycle home together. We could start a bike train if',
    'Our old family photos have no dates. My grandmother still knows the names of the streets. I want to map her stories by'
  ];
  const labels = { none: 'No cue', excerpt: 'Short quote', full: 'Full text' };
  const ratings = { same: 'Same point', different: 'Different point', unsure: 'Unsure', lost: 'Lost' };
  const steps = ['start', 'pause', 'continue', 'review', 'results'];
  let plan, records, trial, source, example;

  function screen(name, focus = true) {
    $('#notice').textContent = '';
    const step = steps.indexOf(name);
    $('#round').textContent = name === 'results' ? 'Session complete' :
      plan.length === 1 ? 'Quick demo' : 'Round ' + (records.length + 1) + ' of 3';
    all('aside li').forEach((item, i) => {
      item.classList.toggle('done', i < step);
      if (i === step) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    $('#stage').replaceChildren($('#screen-' + name).content.cloneNode(true));
    if (focus) {
      $('#stage h2').focus({ preventScroll: true });
      const desk = $('.desk');
      if (desk.getBoundingClientRect().top < 0 || desk.getBoundingClientRect().bottom > innerHeight) {
        desk.scrollIntoView({ block: 'start' });
      }
    }
  }

  function reset(compare = false, focus = true) {
    plan = ThreadTrial.schedule(compare);
    records = [];
    start(focus);
  }

  function start(focus) {
    trial = null;
    source = '';
    screen('start', focus);
    const compare = plan.length === 3;
    example = plan[records.length].example;
    const input = $('#source');
    const mode = $('#mode');
    if (compare) {
      $('#intro').textContent = 'Three rounds, in shuffled order. You’ll get a short quote, the full text or no cue. Use a different idea each time.';
      mode.textContent = 'Quick demo';
      mode.hidden = records.length > 0;
      $('#example').hidden = true;
    }
    function update() {
      const words = ThreadCue.count(input.value);
      $('#count').textContent = words + (words === 1 ? ' word' : ' words');
      $('#pause').disabled = !ThreadCue.extract(input.value);
      $('#write').textContent = !input.value ? 'Restore example' :
        examples.includes(input.value) ? 'Use my words' : 'Clear text';
    }
    input.value = examples[example];
    input.oninput = update;
    update();
    mode.onclick = () => {
      const draft = input.value;
      reset(!compare);
      if (!examples.includes(draft)) {
        $('#source').value = draft;
        $('#source').dispatchEvent(new Event('input'));
      }
    };
    $('#example').onclick = () => {
      example = (example + 1) % examples.length;
      input.value = examples[example];
      update();
    };
    $('#write').onclick = () => {
      input.value = input.value ? '' : examples[example];
      update();
      input.focus();
    };
    $('#pause').onclick = () => {
      source = input.value.trim();
      input.value = '';
      trial = ThreadTrial.round(plan[records.length].arm, source);
      pause();
    };
  }

  function pause() {
    screen('pause');
    const choices = all('.choices button');
    const resume = $('#resume');
    function draw() {
      $('#pairNumber').textContent = 'Pair ' + (trial.attempts + 1) + ' of 3';
      choices.forEach((button, index) => { button.textContent = trial.numbers[index]; });
    }
    function hold() {
      $('#skip').hidden = $('#pairs').hidden = true;
      $('#held').hidden = resume.hidden = false;
      resume.focus();
    }
    draw();
    choices.forEach((button, index) => {
      button.onclick = () => {
        trial.choose(index);
        if (trial.attempts === 3) hold();
        else draw();
      };
    });
    $('#skip').hidden = plan.length === 3;
    $('#skip').onclick = hold;
    resume.onclick = continueThought;
  }

  function continueThought() {
    const cue = trial.resume();
    const arm = plan[records.length].arm;
    screen('continue');
    const total = ThreadCue.count(source);
    $('#arm').textContent = labels[arm] + (cue ? ' · ' + ThreadCue.count(cue) + ' of ' +
      total + (total === 1 ? ' word' : ' words') : '');
    $('#cue').textContent = cue || 'Try to recall your next point unaided.';
    const answer = $('#answer');
    const check = $('#check');
    check.disabled = true;
    answer.oninput = () => {
      check.disabled = !answer.value.trim();
      $('#lost').hidden = !check.disabled;
    };
    $('#lost').onclick = () => {
      trial.check('');
      finish('lost');
    };
    check.onclick = () => {
      const response = answer.value.trim();
      trial.check(response);
      answer.value = '';
      screen('review');
      $('#original').textContent = source;
      $('#response').textContent = response;
      all('[data-rating]').forEach(button => {
        button.onclick = () => finish(button.dataset.rating);
      });
    };
  }

  function finish(outcome) {
    records.push(trial.record(outcome));
    source = '';
    trial = null;
    if (records.length < plan.length) {
      start();
      return;
    }
    screen('results');
    const same = records.filter(r => r.outcome === 'same').length;
    $('#summary').textContent = records.length === 1 ?
      'You marked this thought as “' + ratings[outcome] + '”. Try all three conditions to compare.' :
      'You recognized your intended point in ' + same + ' of 3 rounds.';
    for (const r of records) {
      const row = $('tbody').insertRow();
      const values = [labels[r.arm], r.shownWords + ' / ' + r.sourceWords,
        (r.responseMs / 1000).toFixed(1) + ' s', ratings[r.outcome]];
      for (const value of values) row.insertCell().textContent = value;
    }
    $('#again').textContent = records.length === 1 ? 'Compare 3 cues' : 'New demo';
    $('#again').setAttribute('aria-label', $('#again').textContent);
    $('#again').onclick = () => reset(records.length === 1);
    $('#download').onclick = download;
  }

  function download() {
    const file = new Blob([JSON.stringify({ version: 1, rounds: records }, null, 2)], {
      type: 'application/json'
    });
    const link = document.createElement('a');
    link.download = 'threadkeeper-metrics.json';
    link.href = URL.createObjectURL(file);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  $('#about').onclick = () => $('dialog').showModal();
  $('#close').onclick = () => $('dialog').close();
  $('#clear').onclick = () => {
    reset(false, false);
    $('#notice').textContent = 'Session erased.';
    $('#stage h2').focus({ preventScroll: true });
  };
  window.addEventListener('pagehide', () => {
    $('dialog').close();
    reset(false, false);
  });
  reset(false, false);
})();

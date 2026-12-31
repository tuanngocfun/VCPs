/* Logic shared by the browser and the unit tests. No text in exported records. */
(function (cue) {
  'use strict';

  const arms = ['none', 'excerpt', 'full'];
  const outcomes = ['same', 'different', 'unsure', 'lost'];

  function shuffle(items, random) {
    const order = [...items];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
  }

  function schedule(compare, random = Math.random) {
    if (!compare) return [{ arm: 'excerpt', example: 0 }];
    const examples = shuffle([0, 1, 2], random);
    return shuffle(arms, random).map((arm, index) => ({ arm, example: examples[index] }));
  }

  function displayCue(text, arm) {
    if (!cue.count(text)) throw new Error('Enter a thought first.');
    if (arm === 'none') return '';
    if (arm === 'full') return text.trim();
    if (arm === 'excerpt') return cue.extract(text, 6);
    throw new Error('Unknown condition');
  }

  function pair(random = Math.random) {
    const first = 10 + Math.floor(random() * 90);
    const other = 10 + Math.floor(random() * 89);
    return [first, other >= first ? other + 1 : other];
  }

  function round(arm, text, now = () => performance.now()) {
    const shown = displayCue(text, arm);
    const start = now();
    let step = 'pause';
    let reveal, finish;
    let attempts = 0;
    let correct = 0;
    let lost = false;
    let numbers = pair();

    function requireStep(expected) {
      if (step !== expected) throw new Error('Invalid step');
    }
    return {
      get numbers() { return [...numbers]; },
      get attempts() { return attempts; },
      choose(index) {
        requireStep('pause');
        if (attempts >= 3 || ![0, 1].includes(index)) throw new Error('Invalid choice');
        if (numbers[index] > numbers[1 - index]) correct++;
        attempts++;
        numbers = pair();
      },
      resume() {
        requireStep('pause');
        step = 'continue';
        reveal = now();
        return shown;
      },
      check(answer) {
        requireStep('continue');
        lost = !answer.trim();
        step = 'review';
        finish = now();
      },
      record(outcome) {
        requireStep('review');
        if (!outcomes.includes(outcome) || lost !== (outcome === 'lost')) {
          throw new Error('Invalid self-rating');
        }
        step = 'done';
        // Explicit allowlist. Never spread trial state into the download.
        return {
          arm, outcome,
          sourceWords: cue.count(text),
          shownWords: cue.count(shown),
          choices: attempts, correct,
          pauseMs: Math.round(reveal - start),
          responseMs: Math.round(finish - reveal)
        };
      }
    };
  }

  const api = { schedule, displayCue, pair, round };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.ThreadTrial = api;
})(typeof module !== 'undefined' ? require('./cue.js') : globalThis.ThreadCue);

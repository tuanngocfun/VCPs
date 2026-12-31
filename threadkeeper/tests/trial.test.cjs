'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { schedule, displayCue, pair, round } = require('../trial.js');

const text = 'A private lead. My idea for the seed exchange is';
test('all three arms show only what was assigned', () => {
  assert.equal(displayCue(text, 'full'), text);
  assert.equal(displayCue(text, 'excerpt'), 'idea for the seed exchange is');
  assert.equal(displayCue(text, 'none'), '');
  assert.throws(() => displayCue(text, 'summary'));
  assert.throws(() => displayCue('   ', 'excerpt'));
});

test('a quick demo always starts with an excerpt', () => {
  assert.deepEqual(schedule(false), [{ arm: 'excerpt', example: 0 }]);
});

test('the comparison draws each example and each arm once, independently', () => {
  const seen = new Set();
  for (const a of [0, 0.4, 0.9]) for (const b of [0, 0.9]) {
    for (const c of [0, 0.4, 0.9]) for (const d of [0, 0.9]) {
      const samples = [a,b,c,d];
      const plan = schedule(true, () => samples.shift());
      assert.deepEqual(plan.map(t => t.example).sort(), [0,1,2]);
      assert.deepEqual(plan.map(t => t.arm).sort(), ['excerpt','full','none']);
      seen.add(JSON.stringify(plan));
    }
  }
  assert.equal(seen.size, 36);
});

test('choices have two distinct two-digit values even at the extremes', () => {
  for (const value of [0, 0.01, 0.5, 0.999999]) {
    const [a, b] = pair(() => value);
    assert.notEqual(a, b);
    assert.ok([a, b].every(n => n >= 10 && n <= 99 && Number.isInteger(n)));
  }
});

test('metrics include pause and response durations and exclude the text', () => {
  const times = [1, 102.1, 510.2];
  const r = round('excerpt', text, () => times.shift());
  for (let i = 0; i < 3; ++i) r.choose(Number(r.numbers[0] < r.numbers[1]));
  assert.equal(r.resume(), 'idea for the seed exchange is');
  r.check('The unspoken intention');
  const report = r.record('same');
  assert.deepEqual(report, {
    arm: 'excerpt', outcome: 'same', sourceWords: 10, shownWords: 6,
    choices: 3, correct: 3, pauseMs: 101, responseMs: 408
  });
});

test('skips and abandoned ideas stay visible in the denominator', () => {
  const r = round('none', text);
  assert.equal(r.resume(), '');
  r.check(' ');
  assert.throws(() => r.record('same'));
  const result = r.record('lost');
  assert.equal(result.shownWords, 0);
  assert.equal(result.outcome, 'lost');
  assert.equal(result.choices, 0);
});

test('invalid transitions and repeated submissions cannot create a record', () => {
  const r = round('full', text);
  assert.throws(() => r.check('too early'));
  assert.throws(() => r.choose(2));
  for (let i = 0; i < 3; ++i) r.choose(0);
  assert.throws(() => r.choose(1));
  r.resume();
  assert.throws(() => r.resume());
  assert.throws(() => r.record('lost'));
  r.check('new point');
  assert.throws(() => r.record('lost'));
  assert.throws(() => r.record('invented'));
  assert.equal(r.record('different').outcome, 'different');
  assert.throws(() => r.record('different'));
});

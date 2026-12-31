"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { count, extract } = require("../cue.js");

const example = "Our campus library is empty after six. I want to turn the old book return into a seed exchange, because";

test("the browser and CommonJS entry points expose the same selector", () => {
  assert.equal(globalThis.ThreadCue.extract, extract);
  assert.equal(globalThis.ThreadCue.count, count);
});

test("the demo cues the unfinished idea within six words", () => {
  assert.equal(extract(example), "return into a seed exchange, because");
  assert.equal(extract(example, 3), "seed exchange, because");
});

test("a new sentence or line takes precedence over filling the budget", () => {
  assert.equal(extract("She asked “when?” Try next week"), "Try next week");
  assert.equal(extract("First draft\r\n  one change"), "one change");
  assert.equal(extract("古い案。 新しい案は"), "新しい案は");
  assert.equal(extract("blue thread."), "blue thread.");
});

test("ignore hesitation at the edges while preserving the original middle", () => {
  assert.equal(extract("Hmm, the  blue\tbox, um... UH"), "the  blue\tbox,");
  assert.equal(extract("Open, um, the book. Ừm… ờ"), "Open, um, the book.");
  for (const text of ["", " \t\n", "… — !!!", "Um. ờ?", undefined, null, 42]) {
    assert.equal(extract(text), "");
  }
});

test("move the window back for an adjacent negation without widening it", () => {
  assert.equal(extract("Please do NOT open the blue door today", 5), "NOT open the blue door");
  assert.equal(extract("Don’t set up the stand yet", 5), "Don’t set up the stand");
  assert.equal(extract("We should never open the west door after midnight", 5), "never open the west door");
  const phrase = "không mở cánh cửa này".normalize("NFD");
  assert.equal(extract("Mình " + phrase + " nhé", 5), phrase);
});

test("only positive safe integer budgets permit a cue", () => {
  for (const budget of [-1, 0, 1.5, NaN, Infinity, "3", null]) {
    assert.equal(extract(example, budget), "");
  }
});

test("count uses the same whitespace boundary for every script", () => {
  assert.equal(count(" \t\n"), 0);
  assert.equal(count(null), 0);
  assert.equal(count("  one…\nngôi\u00a0nhà   友達  🧵 "), 5);
});

test("each nonempty cue is a reproducible contiguous slice within its budget", () => {
  for (const text of [
    example, "Một   điều,  ừm…", "green 🧵 and\tblue", "  hello.   Wait, don't go yet",
    "remember the ticket — not the seat number, please", "one ".repeat(250),
  ]) {
    for (let budget = 1; budget <= 12; budget++) {
      const cue = extract(text, budget);
      assert.ok(text.includes(cue));
      assert.ok(count(cue) >= 1 && count(cue) <= budget);
      assert.equal(cue, extract(text, budget));
    }
  }
});

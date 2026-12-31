// One whitespace-delimited token is one unit of the display budget.
(() => {
  "use strict";

  const filler = /^\p{P}*(?:um+|uh+|erm*|h+m+|ừm+|ờ+)\p{P}*$/u;
  const negative = /^\p{P}*(?:not|no|never|cannot|without|\p{L}+n['’]t|không|đừng|chưa|chẳng)\p{P}*$/u;
  const sentenceEnd = /[.!?…。！？]["'”’)}\]]*$/u;

  function count(text) {
    return typeof text === "string" ? (text.match(/\S+/gu) || []).length : 0;
  }

  function extract(text, budget = 6) {
    if (typeof text !== "string" || !Number.isSafeInteger(budget) || budget < 1) return "";
    const tokens = Array.from(text.matchAll(/\S+/gu), match => ({
      start: match.index,
      end: match.index + match[0].length,
      key: match[0].normalize("NFC").toLowerCase()
    }));
    const skip = token => /^\p{P}+$/u.test(token.key) || filler.test(token.key);
    let last = tokens.length - 1;
    while (last >= 0 && skip(tokens[last])) last--;
    if (last < 0) return "";

    // Work backwards from the latest content, stopping at a sentence or line break.
    let first = last;
    while (first > 0) {
      const previous = tokens[first - 1];
      if (sentenceEnd.test(previous.key) || /[\r\n]/u.test(text.slice(previous.end, tokens[first].start))) break;
      first--;
    }

    let start = Math.max(first, last - budget + 1);
    while (start < last && skip(tokens[start])) start++;
    // Avoid dropping a nearby "not" or "don't" at the cut. This is a local
    // heuristic, not a guarantee of preserving the meaning of the sentence.
    for (let i = start - 1; i >= Math.max(first, start - 2); i--) {
      if (negative.test(tokens[i].key)) {
        start = i;
        last = Math.min(last, start + budget - 1);
        break;
      }
    }

    // Normalization is for comparisons only. Even internal spacing is verbatim.
    return text.slice(tokens[start].start, tokens[last].end);
  }

  globalThis.ThreadCue = Object.freeze({ count, extract });
  if (typeof module !== "undefined") module.exports = globalThis.ThreadCue;
})();

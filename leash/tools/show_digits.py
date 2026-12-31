#!/usr/bin/env python3
"""Build an offline MNIST explorer from Leash's saved native and filtered runs."""
import argparse
import csv
import hashlib
import json
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def templates(path):
    with path.open(encoding="ascii", newline="") as stream:
        # bytes checks every pixel's range before it can be used in the page.
        rows = [bytes(map(int, row)) for row in csv.reader(stream)]
    require(len(rows) == 10 and all(len(r) == 28 * 28 for r in rows),
            "expected ten 28 by 28 digit templates")
    return b"".join(rows)


def read_evidence(folder):
    raw = json.loads((folder / "mnist.json").read_bytes())
    filtered = json.loads((folder / "mnist_combined.json").read_bytes())
    require(raw["stdin_sha256"] == filtered["input_sha256"], "input stream mismatch")
    require(type(raw["train"]) is int and 0 < raw["train"] == filtered["labels_preserved"],
            "training set size mismatch")
    models = [templates(folder / name)
              for name in ("mnist_centroids.csv", "mnist_filtered_centroids.csv")]
    pairs = []
    with (folder / "mnist_paired.csv").open(encoding="ascii", newline="") as stream:
        reader = csv.reader(stream)
        require(next(reader, None) == ["test_index", "truth", "raw", "filtered", "numpy_filtered"],
                "unexpected columns in paired results")
        for i, row in enumerate(reader):
            index, truth, before, after, reference = map(int, row)
            require(index == i and all(0 <= v <= 9 for v in (truth, before, after)),
                    f"bad test index or label at row {i}")
            require(after == reference, f"filtered prediction disagrees with NumPy at row {i}")
            pairs.append([truth, before, after])
    require(len(pairs) == raw["test"] == filtered["test"], "test set size mismatch")

    # Rebuild each native output stream. Mixing files from different runs must fail.
    correct = []
    for mode, report in enumerate((raw, filtered)):
        matrix = [[0] * 10 for _ in range(10)]
        predictions = bytearray()
        for pair in pairs:
            guess = pair[mode + 1]
            predictions.append(guess)
            matrix[pair[0]][guess] += 1
        require(matrix == report["confusion_truth_rows"], "confusion matrix mismatch")
        correct.append(sum(matrix[d][d] for d in range(10)))
        digest = hashlib.sha256(models[mode] + predictions).hexdigest()
        runs = filtered["plans"].values() if mode else [raw]
        require(runs and all(run["stdout_sha256"] == digest for run in runs),
                "template or prediction bytes disagree with native stdout")

    require(correct == [raw["correct"], filtered["filtered_correct"]]
            and correct[0] == filtered["raw_correct"], "accuracy counts disagree")
    require(sum(a != b for _, a, b in pairs) == filtered["different_predictions"]
            and sum(a != t == b for t, a, b in pairs) == filtered["fixed"]
            and sum(a == t != b for t, a, b in pairs) == filtered["lost"],
            "paired changes disagree with the combined report")
    # Only integers and lists reach the inline script. Paths and report strings stay local.
    return [raw["train"], list(models[0]), list(models[1]), pairs]


PAGE = r"""<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<title>Leash · MNIST prediction explorer</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f5f5ef;color:#182d36;font:15px/1.48 system-ui,sans-serif;
     font-variant-numeric:tabular-nums;--teal:#046258;--ink:#182d36;--line:#d7dfda}
main{width:min(1180px,94%);margin:auto;padding:26px 0}
header,.line,.controls{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
header,.eyebrow{font:600 12px/1.4 ui-monospace,monospace;letter-spacing:.09em;text-transform:uppercase}
header{border-bottom:1px solid #9cafa8;padding-bottom:14px;color:var(--teal)}
h1{font:normal clamp(32px,4vw,54px)/1.07 Georgia,serif;letter-spacing:-.03em;margin:26px 0 10px}
h2{margin:0;font-size:19px;letter-spacing:-.025em}
p{color:#465b65;margin:6px 0 14px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);background:var(--ink);color:white;
       padding:20px 0;border-radius:14px;margin:22px 0 16px}
.stats div{padding:0 clamp(10px,3vw,32px);border-left:1px solid #50606a}
.stats div:first-child{border:none}
.stats strong{display:block;font-size:clamp(20px,4vw,40px);line-height:1.3;letter-spacing:-.04em}
.stats small{display:block;color:#d7e4e3}
.stats div:last-child strong{color:#afe5da}
section{min-width:0;border:1px solid var(--line);border-radius:14px;background:white;padding:20px}
section p,footer,.controls{font-size:14px}
button{font:inherit;color:inherit;background:white;border:1px solid #c0cec9;border-radius:7px;
       padding:6px 11px;cursor:pointer}
button[aria-pressed=true]{background:var(--teal);color:white;border-color:var(--teal)}
button:disabled{color:#68787a;background:#f2f5f3;cursor:default}
button:enabled:hover{box-shadow:inset 0 0 0 2px #659e95}
button:focus-visible,.scroll:focus-visible{outline:3px solid #b24600;outline-offset:2px}
#strip{display:grid;grid-template-columns:repeat(10,1fr);gap:8px}
figure{margin:0;text-align:center;font:600 14px ui-monospace,monospace}
canvas{display:block;width:100%;image-rendering:pixelated;border-radius:6px;margin-bottom:7px}
.detail{display:grid;grid-template-columns:1.12fr 1fr;gap:16px;margin-top:16px}
.scroll{overflow:auto;padding:5px}
table{width:100%;border-collapse:collapse;font-size:14px;text-align:right}
th{font-weight:600;color:#465b65}
#matrix{table-layout:fixed;text-align:center;border-collapse:separate;border-spacing:3px;min-width:408px}
#matrix th{font-size:13px}
#matrix td{padding:0}
#matrix button{display:block;width:100%;min-height:35px;border:none;padding:5px 0;
               font-size:clamp(12px,1.1vw,14px);border-radius:5px}
#matrix [aria-pressed=true]{box-shadow:inset 0 0 0 3px #be5400,inset 0 0 0 5px white}
.key{display:flex;gap:14px;margin-top:10px;flex-wrap:wrap;font-size:13px}
.key span:before{content:"";display:inline-block;width:11px;height:11px;margin-right:6px;border-radius:2px}
.right:before{background:#147369}.wrong:before{background:#d2804c}
#filters{justify-content:flex-start;gap:6px}
#filters button{font-size:13px;padding:5px 9px}
#records th,#records td{border-bottom:1px solid #e6ebe8;padding:6px}
#records th:last-child,#records td:last-child{text-align:left;padding-left:16px}
#records .fixed{color:var(--teal);font-weight:bold}
#records .lost{color:#9a3b09;font-weight:bold}
.controls{margin:14px 0 4px}
footer{margin-top:22px;color:#465b65;max-width:90ch}
@media(max-width:970px){.detail{grid-template-columns:1fr}}
@media(max-width:650px){
 #strip{grid-template-columns:repeat(5,1fr)}section{padding:13px}
 .stats{grid-template-columns:1fr 1fr;row-gap:12px}.stats div:last-child{grid-column:1/-1;border:none}
 .stats div:last-child strong{display:inline;margin-left:10px}
 .eyebrow{font-size:11px}#records{font-size:12px}
}
</style>
<main>
<header><span>Leash &nbsp; / &nbsp; MNIST</span><span>Native run &nbsp; · &nbsp; Offline explorer</span></header>
<h1>Which predictions changed?</h1>
<noscript>Enable JavaScript to explore the results stored in this file.</noscript>
<p id="intro"></p>
<div class="stats">
 <div><span class="eyebrow">Raw accuracy</span><strong id="raw"></strong><small id="rawCount"></small></div>
 <div><span class="eyebrow">Filtered accuracy</span><strong id="filtered"></strong><small id="filteredCount"></small></div>
 <div><span class="eyebrow">Net change</span><strong id="delta"></strong><small id="net"></small></div>
</div>
<section>
 <div class="line">
  <h2>Learned digit templates</h2>
  <div role="group" aria-label="Model for templates and confusion matrix">
   <button id="before" aria-pressed="true">Raw</button>
   <button id="after" aria-pressed="false">Filtered</button>
  </div>
 </div>
 <p>Each tile shows a rounded 28 × 28 training mean. Black is 0 and white is 255.
 The selector also updates the matrix.</p>
 <div id="strip"></div>
</section>
<div class="detail">
 <section>
  <h2 id="matrixTitle">Confusion matrix</h2>
  <p>Rows give the true digit. Columns give the predicted digit. Select a count to inspect its test cases.</p>
  <div class="scroll" tabindex="0" role="region" aria-label="Scrollable confusion matrix">
   <table id="matrix" aria-labelledby="matrixTitle"></table>
  </div>
  <div class="key"><span class="right">Correct</span><span class="wrong">Error</span>Deeper color means more cases.</div>
 </section>
 <section>
  <div class="line"><h2>Paired predictions</h2><button id="reset">Clear filters</button></div>
  <p id="scope"></p>
  <div id="filters" class="line" role="group" aria-label="Prediction outcomes"></div>
  <div class="controls">
   <span id="range" role="status"></span>
   <div><button id="prev">Previous</button> <button id="next">Next</button></div>
  </div>
  <div class="scroll">
   <table id="records" aria-label="Individual MNIST predictions">
    <thead><tr><th>Index</th><th>Truth</th><th>Raw</th><th>Filtered</th><th>Outcome</th></tr></thead>
    <tbody id="rows"></tbody>
   </table>
  </div>
 </section>
</div>
<footer>
 <strong>How to read this run</strong>
 Leash trained one nearest-centroid model on raw images and another after applying the same tone filter
 to training and test pixels. Each model picks the closest template by squared distance. The accuracy
 difference is in percentage points (pp) on one held-out split. A changed error switches between two wrong
 digits. Indices start at zero. This file includes learned averages and prediction records only.
</footer>
</main>
<script>
"use strict";
const [training, rawModel, filteredModel, pairs] = __DATA__;
const el = id => document.getElementById(id);
const number = n => n.toLocaleString("en-US");
const rate = n => pairs.length ? (100 * n / pairs.length).toFixed(2) : "—";
const sign = n => n > 0 ? "+" : "";
const labels = ["Both correct", "Fixed", "Lost", "Changed error", "Same error"];
const records = pairs.map(([truth, raw, filtered], index) => {
  const outcome = raw === truth ? (filtered === truth ? 0 : 2)
                : filtered === truth ? 1 : raw !== filtered ? 3 : 4;
  return {index, truth, raw, filtered, outcome};
});
const counts = labels.map((_, k) => records.filter(r => r.outcome === k).length);
const net = counts[1] - counts[2];
el("intro").textContent = number(training) + " training images · " + number(pairs.length) +
  " test images. Filtering fixed " + number(counts[1]) + " errors, lost " + number(counts[2]) +
  " correct predictions and changed " + number(counts[3]) + " errors to other wrong digits.";
for (const [id, n] of [["raw", counts[0]+counts[2]], ["filtered", counts[0]+counts[1]]]) {
  el(id).textContent = pairs.length ? rate(n) + "%" : "—";
  el(id+"Count").textContent = number(n) + " / " + number(pairs.length) + " correct";
}
el("delta").textContent = pairs.length ? sign(net) + rate(net) + " pp" : "—";
el("net").textContent = sign(net) + number(net) + " correct predictions";

function add(parent, tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}
function drawTemplates(model, name) {
  el("strip").replaceChildren();
  for (let d = 0; d < 10; d++) {
    const tile = add(el("strip"), "figure");
    const canvas = add(tile, "canvas");
    canvas.width = canvas.height = 28;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", name + " mean training image for digit " + d);
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(28, 28);
    for (let i = 0; i < 784; i++) {
      const v = model[784*d + i];
      img.data.set([v, v, v, 255], 4*i);
    }
    ctx.putImageData(img, 0, 0);
    add(tile, "figcaption", d);
  }
}

let mode = "raw", cell = null, outcome = -1, offset = 0, subset = [];
const pageSize = 10;
function drawMatrix(name) {
  const matrix = Array.from({length:10}, () => Array(10).fill(0));
  for (const r of records) matrix[r.truth][r[mode]]++;
  const peak = Math.max(1, ...matrix.flat());
  const table = el("matrix");
  table.replaceChildren();
  el("matrixTitle").textContent = name + " confusion matrix";
  const head = add(add(table, "thead"), "tr");
  add(head, "th", "↓ / →");
  const body = add(table, "tbody");
  matrix.forEach((row, t) => {
    add(head, "th", t).scope = "col";
    const tr = add(body, "tr");
    add(tr, "th", t).scope = "row";
    row.forEach((n, p) => {
      const button = add(add(tr, "td"), "button", n);
      button.title = "True " + t + ", predicted " + p + " · " + number(n) + " cases";
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-pressed", "false");
      const rgb = t === p ? "4,98,88" : "177,69,11";
      const alpha = n ? .15 + .85 * Math.sqrt(n / peak) : 0;
      button.style.backgroundColor = "rgba(" + rgb + "," + alpha + ")";
      button.style.color = alpha > .72 ? "white" : "#10222a";
      button.onclick = () => {
        const selected = cell && cell.button === button;
        if (cell) cell.button.setAttribute("aria-pressed", "false");
        cell = selected ? null : {t, p, button};
        button.setAttribute("aria-pressed", String(!selected));
        filterRows(-1);
      };
    });
  });
}

const buttons = ["All", "Changed", ...labels].map((label, i) => {
  const button = add(el("filters"), "button");
  // -1 selects everything, -2 selects changed predictions, 0..4 select one outcome.
  const code = i === 0 ? -1 : i === 1 ? -2 : i - 2;
  button.onclick = () => filterRows(code);
  return {button, label, code};
});
function filterRows(code) {
  outcome = code;
  const group = cell ? records.filter(r => r.truth === cell.t && r[mode] === cell.p) : records;
  el("scope").textContent = cell ? "True " + cell.t + " · " + mode + " prediction " + cell.p :
    "All test cases · choose an outcome or matrix cell";
  for (const item of buttons) {
    const matches = item.code === -1 ? group : group.filter(r =>
      item.code === -2 ? r.raw !== r.filtered : r.outcome === item.code);
    item.button.textContent = item.label + " " + number(matches.length);
    item.button.setAttribute("aria-pressed", String(code === item.code));
    if (code === item.code) subset = matches;
  }
  showPage(0);
}
function showPage(start) {
  offset = start;
  const end = Math.min(start + pageSize, subset.length);
  el("prev").disabled = start === 0;
  el("next").disabled = end === subset.length;
  el("range").textContent = end ? number(start+1) + "–" + number(end) + " of " + number(subset.length) :
    "No matching test cases";
  el("rows").replaceChildren();
  for (const r of subset.slice(start, end)) {
    const row = add(el("rows"), "tr");
    add(row, "th", r.index).scope = "row";
    for (const value of [r.truth, r.raw, r.filtered]) add(row, "td", value);
    const status = add(row, "td", labels[r.outcome]);
    status.className = r.outcome === 1 ? "fixed" : r.outcome === 2 ? "lost" : "";
  }
}
function selectModel(key) {
  mode = key;
  cell = null;
  const raw = mode === "raw", name = raw ? "Raw" : "Filtered";
  el("before").setAttribute("aria-pressed", String(raw));
  el("after").setAttribute("aria-pressed", String(!raw));
  drawTemplates(raw ? rawModel : filteredModel, name);
  drawMatrix(name);
  filterRows(outcome);
}
el("before").onclick = () => selectModel("raw");
el("after").onclick = () => selectModel("filtered");
el("reset").onclick = () => {
  if (cell) cell.button.setAttribute("aria-pressed", "false");
  cell = null;
  filterRows(-1);
};
el("prev").onclick = () => showPage(offset - pageSize);
el("next").onclick = () => showPage(offset + pageSize);
selectModel("raw");
</script>
</html>
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="directory with both MNIST runs")
    parser.add_argument("output", type=Path, help="HTML file to write")
    args = parser.parse_args()
    try:
        data = read_evidence(args.folder)
        page = PAGE.replace("__DATA__", json.dumps(data, separators=(",", ":")))
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_bytes(page.encode("utf-8"))
    except (OSError, ValueError, KeyError, TypeError, csv.Error) as error:
        parser.error(str(error))
    print(f"Wrote offline explorer with {len(data[-1])} paired test predictions")


if __name__ == "__main__":
    main()

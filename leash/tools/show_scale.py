#!/usr/bin/env python3
"""Write one offline HTML file from the archived native scaling results."""
import argparse
import base64
import json
import math
from pathlib import Path
from statistics import median

from replay_scale import ARMS, check_fields, model_outputs, predictions, require, score


def timing(record, rounds):
    samples = record["measurements"]
    require([s["round"] for s in samples] == list(range(rounds + 1)), "invalid round order")
    ms = [s["ms"] for s in samples]
    require(all(math.isfinite(t) and t > 0 for t in ms), "invalid time sample")
    mid = median(ms[1:])
    check_fields(record, "timings", median_ms=mid)
    work, bound = record["measured_work"], record["bound"]["work_bound"]
    require(type(work) is int and type(bound) is int and 0 < work <= bound, "invalid work counts")
    return dict(ms=ms, median=mid, work=work, bound=bound)


def collect(folder):
    pairs = predictions(folder / "predictions.csv")
    scores = [score(pairs, i) for i in range(1, 5)]
    scaling, scans = [], []
    hashes = None
    for subdir in (".", "hosted-2", "hosted-3", "hosted-4", "local"):
        path = folder / subdir
        if subdir == "local" and not (path / "summary.json").exists():
            continue
        report = json.loads((path / "summary.json").read_bytes())
        check_fields(report, subdir, test=len(pairs), train=60000, schema="leash-scale-1")
        programs = report["programs"]
        digests = [programs[key]["stdout_sha256"] for key in ARMS]
        require(hashes is None or digests == hashes, "model outputs differ across hosts")
        hashes = digests
        for key, stats in zip(ARMS, scores):
            check_fields(programs[key], key, **stats)
        scaling.append([timing(programs[key], 4) for key in ARMS])
        if subdir == "." or (subdir == "local" and not (path / "pruning.json").exists()):
            continue
        variants = json.loads((path / "pruning.json").read_bytes())
        group = []
        for name in ("full", "rows", "middle"):
            check_fields(variants[name], name, stdout_sha256=hashes[-1])
            group.append(timing(variants[name], 3))
        scans.append(group)
    # Restrict embedded model data to the base64 alphabet.
    models = [base64.b64encode(data).decode("ascii")
              for data in model_outputs(folder, pairs, report)]
    return dict(pairs=pairs, scores=[s["correct"] for s in scores], scaling=scaling,
                scans=scans, models=models)


PAGE = r"""<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Leash · Scaling a digit classifier</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f5f5ef;color:#182d36;font:15px/1.45 system-ui,sans-serif;
     font-variant-numeric:tabular-nums;--green:#046258;--line:#d7dfda}
main{width:min(1160px,94%);margin:auto;padding:24px 0}
header,.line{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
header{font:600 12px ui-monospace,monospace;letter-spacing:.1em;text-transform:uppercase;
       color:var(--green);padding-bottom:14px;border-bottom:1px solid #9cafa8}
h1{font:normal clamp(34px,4vw,52px)/1.08 Georgia,serif;letter-spacing:-.035em;margin:22px 0 10px}
h2,h3{font-size:21px;letter-spacing:-.025em;margin:0}
h3{font-size:16px}
section{margin-top:24px}
p,footer{margin:7px 0 13px;color:#455b65;font-size:14px}
footer{margin:22px 0 0;max-width:98ch}
button,select{font:inherit;color:inherit;background:white;cursor:pointer;border:1px solid #b3c5bd;
              border-radius:7px;padding:6px 10px}
button[aria-pressed=true]{background:var(--green);border-color:var(--green);color:white}
button:disabled{color:#5b6d72;cursor:default;background:#edf0ed}
button:enabled:hover,select:hover{box-shadow:inset 0 0 0 2px #68a69e}
button:focus-visible,select:focus-visible{outline:3px solid #b54c09;outline-offset:2px}
label{font-size:14px;font-weight:600}select{margin-left:6px}
.cards,.pair{display:grid;gap:12px;grid-template-columns:repeat(4,1fr)}
#scan{grid-template-columns:repeat(3,1fr)}
.pair{grid-template-columns:1fr 1fr}
article{min-width:0;border-radius:12px;padding:16px;background:white;border:1px solid var(--line)}
.score{font-size:30px;font-weight:650;color:var(--green);letter-spacing:-.035em;line-height:1.3}
.track{height:6px;background:#e3ece7;border-radius:4px;overflow:hidden;margin:5px 0 10px}
.fill{height:100%;background:#178276}
.trials,.ticks{display:grid;grid-template-columns:repeat(2,1fr);gap:4px 8px;font-size:13px}
.trials span,.warm,.median{display:flex;justify-content:space-between;gap:5px}
.median{font-size:15px;font-weight:650}
.warm{font-size:13px;color:#634814;background:#fcf4dd;border-radius:4px;margin:6px 0;padding:3px 5px}
.ticks{margin-top:10px;padding-top:8px;border-top:1px solid var(--line)}
.ticks small{display:block;font-size:12px;color:#485d65}
#impact,#saving{font-size:16px}
table{border-collapse:collapse;width:100%;text-align:right;font-size:14px}
th{color:#415760;font-weight:600}
td,th{padding:6px 4px;border-bottom:1px solid #e2e8e4}
th:first-child{text-align:left}
#digits button{min-width:38px;padding:3px 6px}
#digits td:last-child{font-weight:bold;color:var(--green)}
#digits td:nth-child(4){color:#934012}
#filters{justify-content:flex-start;gap:5px;margin-bottom:12px}
#filters button{font-size:13px;padding:5px 8px}
#pager{margin:14px 0 0;font-size:14px}
#scope{font-size:14px;margin:0 0 7px}
@media(max-width:990px){.cards{grid-template-columns:repeat(2,1fr)}.pair{grid-template-columns:1fr}}
@media(max-width:720px){
 #scan{grid-template-columns:1fr}.cards{gap:7px}article{padding:10px}
 #models .trials,#models .ticks{grid-template-columns:1fr}
 #models .ticks small{display:inline}#models .ticks span{display:flex;justify-content:space-between}
 #models .ticks,#models .ticks small{font-size:11px}
 #models .median,#models .warm{font-size:12px}#models .warm{padding:3px}
 .score{font-size:25px}td,th{padding:5px 2px;font-size:12px}
 #models h3{font-size:14px}button,select{padding:6px}
}
@media(max-width:370px){#models{grid-template-columns:1fr}}
#tiles{display:flex;gap:7px;flex-wrap:wrap}
#tiles canvas{width:56px;height:56px;border-radius:4px;image-rendering:pixelated}
</style>
<main>
<header><span>Leash &nbsp; / &nbsp; MNIST</span><span>Native scaling study</span></header>
<h1>What does a better digit classifier cost?</h1>
<noscript>Enable JavaScript to explore the data stored in this file.</noscript>
<p id="impact" role="status"></p>
<section>
 <div class="line"><h2>01 &nbsp; Model size</h2><label>Host run<select id="host"></select></label></div>
 <p>The original learns 10 templates in one pass. Each larger program makes three passes.
 Accuracy covers 10,000 test cases. Bars show median process time on a common scale within this group.</p>
 <div class="cards" id="models"></div>
</section>
<section>
 <div class="line"><h2>02 &nbsp; Which predictions changed?</h2>
 <label>Compare with original<select id="model">
 <option value="2">10 templates · K = 1</option><option value="3">40 templates · K = 4</option>
 <option value="4" selected>160 templates · K = 16</option></select></label></div>
 <p>Select a true digit to inspect its cases. A fix changes a wrong prediction to a correct one.
 A loss does the reverse. Changed cases also include switches between two wrong digits.</p>
 <div class="pair">
  <article><table aria-label="Change by true digit">
   <thead><tr><th>Digit</th><th>Tests</th><th>Fixed</th><th>Lost</th><th>Net correct</th></tr></thead>
   <tbody id="digits"></tbody></table></article>
  <article><div id="scope"></div>
   <div id="filters" class="line" role="group" aria-label="Outcome"></div>
   <table aria-label="Test predictions"><thead><tr><th>Index</th><th>Truth</th><th>Original</th><th>Selected</th></tr></thead>
   <tbody id="cases"></tbody></table>
   <div id="pager" class="line"><span id="range" role="status"></span>
    <div><button id="prev">Previous</button> <button id="next">Next</button></div></div>
  </article>
 </div>
 <div id="templates"><p id="caption"></p><div id="tiles"></div></div>
</section>
<section>
 <div class="line"><h2>03 &nbsp; Stop a losing search early</h2>
 <label>Scan run<select id="scanHost"></select></label></div>
 <p>All three searches produced identical model and prediction bytes for 160 templates.
 The two early exits stop when a partial distance reaches the best score. Compare within this separate timing series.</p>
 <div id="scan" class="cards"></div><p id="saving" role="status"></p>
</section>
<footer>Each trial retrains on the same 60,000 images. Times in milliseconds include startup, training,
 prediction, I/O and metering. Medians exclude the warmup. Ticks count Leash statements and loop tests.
 The compiler bounds work before execution. Results describe one split and seed order.
 Test indices start at zero. The images are learned class averages.</footer>
</main>
<script>
"use strict";
const {pairs, scores, scaling, scans, models} = __DATA__;
const el = id => document.getElementById(id);
const fmt = n => n.toLocaleString("en-US");
const ms = n => n.toFixed(3);
const change = (a,b) => (100*(b/a-1)).toFixed(1) + "%";
function add(parent, tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  parent.append(node);
  return node;
}
function cards(id, group, names) {
  const root = el(id);
  root.replaceChildren();
  const peak = Math.max(...group.map(r => r.median));
  group.forEach((r,i) => {
    const box = add(root,"article");
    add(box,"h3",names[i]);
    const value = id === "models" ? (100*scores[i]/pairs.length).toFixed(2)+"%" :
      (group[0].median/r.median).toFixed(2)+"× speed";
    add(box,"div",value,"score");
    const med = add(box,"div","Median","median");
    add(med,"span",ms(r.median)+" ms");
    add(add(box,"div",undefined,"track"),"div",undefined,"fill").style.width = (100*r.median/peak)+"%";
    add(add(box,"div","Warmup","warm"),"span",ms(r.ms[0]));
    const trials = add(box,"div",undefined,"trials");
    r.ms.slice(1).forEach((t,j) => add(add(trials,"span","R"+(j+1)),"b",ms(t)));
    const ticks = add(box,"div",undefined,"ticks");
    for (const [key,n] of [["Ticks",r.work],["Bound",r.bound]]) {
      const cell = add(ticks,"span");
      add(cell,"small",key+" ");
      add(cell,"b",fmt(n));
    }
  });
}
function selector(id, groups, start, render) {
  const runs = ["53055652606","53056000771","53056412969","53056803909","Local"];
  groups.forEach((_,i) => add(el(id),"option",runs[i+start]).value = i);
  el(id).onchange = () => render(groups[Number(el(id).value)]);
  render(groups[0]);
}
selector("host",scaling,0,group => {
  cards("models",group,["Original","10 templates","40 templates","160 templates"]);
  el("impact").textContent = "With 160 templates, Leash got "+fmt(scores[3]-scores[0])+
    " more digits right. Median runtime was "+(group[3].median/group[0].median).toFixed(1)+"× the original.";
});
selector("scanHost",scans,1,group => {
  cards("scan",group,["Complete scan","Top to bottom","Middle first"]);
  const a=group[0], b=group[2];
  el("saving").textContent = "Middle first relative to a complete scan · median time "+
    change(a.median,b.median)+" · measured ticks "+change(a.work,b.work)+" · upper bound "+change(a.bound,b.bound);
});

let column=4, digit=-1, filter=1, offset=0, rows=[];
const pageSize=9;
const outcomes = ["All","Fixed","Lost","Changed"];
function drawTemplates() {
  el("tiles").replaceChildren();
  el("templates").hidden = column===2;
  if (column===2) return;
  const d=digit<0 ? 5 : digit;
  const pixels=atob(models[column-3]), k=column===4 ? 16 : 4;
  el("caption").textContent="Learned templates for digit "+d+" · Select a digit above to see its writing styles.";
  for (let slot=0; slot<k; slot++) {
    const canvas=add(el("tiles"),"canvas");
    canvas.width=canvas.height=28;
    canvas.setAttribute("role","img");
    canvas.setAttribute("aria-label","Digit "+d+" template "+(slot+1));
    const ctx=canvas.getContext("2d"), img=ctx.createImageData(28,28);
    for (let i=0; i<784; i++) {
      const intensity=pixels.charCodeAt((d*k+slot)*784+i);
      img.data.set([intensity,intensity,intensity,255],4*i);
    }
    ctx.putImageData(img,0,0);
  }
}
function selectDigit(d) {
  digit=d;
  drawTemplates();
  Array.from(el("digits").querySelectorAll("button")).forEach((b,i) =>
    b.setAttribute("aria-pressed",String(i-1===d)));
  el("scope").textContent = d<0 ? "All true digits" : "True digit "+d;
  refresh();
}
function drawDigits() {
  column=Number(el("model").value);
  el("digits").replaceChildren();
  for (let d=-1; d<10; d++) {
    let total=0, fixed=0, lost=0;
    for (const p of pairs) {
      if (d>=0 && d!==p[0]) continue;
      total++;
      if (p[1]!==p[0] && p[column]===p[0]) fixed++;
      if (p[1]===p[0] && p[column]!==p[0]) lost++;
    }
    const tr=add(el("digits"),"tr");
    const button=add(add(tr,"th"),"button",d<0 ? "All" : d);
    button.setAttribute("aria-label",d<0 ? "All digits" : "True digit "+d);
    button.onclick=()=>selectDigit(d);
    for (const n of [total,fixed,lost]) add(tr,"td",fmt(n));
    add(tr,"td",(fixed>lost?"+":"")+fmt(fixed-lost));
  }
  selectDigit(digit);
}
const buttons=outcomes.map((name,k) => {
  const b=add(el("filters"),"button");
  b.onclick=()=>{filter=k; refresh()};
  return b;
});
function refresh() {
  const groups=outcomes.map(()=>[]);
  pairs.forEach((p,i) => {
    if (digit>=0 && digit!==p[0]) return;
    groups[0].push(i);
    if (p[1]===p[column]) return;
    groups[3].push(i);
    if (p[column]===p[0]) groups[1].push(i);
    if (p[1]===p[0]) groups[2].push(i);
  });
  buttons.forEach((b,k) => {
    b.textContent=outcomes[k]+" "+fmt(groups[k].length);
    b.setAttribute("aria-pressed",String(k===filter));
  });
  rows=groups[filter];
  show(0);
}
function show(start) {
  offset=start;
  const stop=Math.min(rows.length,start+pageSize);
  el("cases").replaceChildren();
  for (const i of rows.slice(start,stop)) {
    const tr=add(el("cases"),"tr"), p=pairs[i];
    add(tr,"th",i).scope="row";
    for (const n of [p[0],p[1],p[column]]) add(tr,"td",n);
  }
  el("prev").disabled=start===0;
  el("next").disabled=stop===rows.length;
  el("range").textContent=stop ? fmt(start+1)+"–"+fmt(stop)+" of "+fmt(rows.length) : "No matching cases";
}
el("prev").onclick=()=>show(offset-pageSize);
el("next").onclick=()=>show(offset+pageSize);
el("model").onchange=drawDigits;
drawDigits();
</script>
</html>
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    data = json.dumps(collect(args.folder), separators=(",", ":"), allow_nan=False)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(PAGE.replace("__DATA__", data).encode("utf-8"))


if __name__ == "__main__":
    main()

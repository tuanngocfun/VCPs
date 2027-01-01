"""Build a self-contained replay of the two recorded Leash optimizer decisions."""
import argparse
import json
from pathlib import Path

from replay_optimizer import replay


def load(folder):
    search = json.loads((folder / "search.json").read_bytes())
    evaluation = json.loads((folder / "evaluation.json").read_bytes())
    return dict(candidates=search["candidates"], limit=search["cap"], chosen=search["winner"],
                time=search["elapsed_ns"], tests=evaluation["trials"], stress=evaluation["stress"])


PAGE = r"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Leash · Which program fits?</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f6f5ef;color:#142f34;font:16px/1.45 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:1150px;padding:24px;margin:auto}header,.line,.toolbar,.note{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header{color:#006653;letter-spacing:1.5px;border-bottom:1px solid #9daea1;padding:0 0 15px;font:bold 12px monospace}
h1{font:normal clamp(2rem,5vw,3.7rem)/1.06 Georgia,serif;letter-spacing:-.04em;margin:34px 0 12px}
p{margin:6px 0 14px;color:#425864;max-width:84ch}h2{font-size:20px;margin:16px 0 8px}
select,button{font:inherit;color:inherit;border:1px solid #aec1b8;border-radius:6px;background:white;padding:7px;cursor:pointer}
button:hover,button:focus-visible,select:focus-visible{outline:2px solid #208476;outline-offset:2px}
label{font-weight:600;font-size:14px}select{margin-left:8px;font-weight:500}
.toolbar{margin:20px 0 14px}.result{border-radius:12px;background:#063f3f;color:white;padding:20px;display:grid;grid-template-columns:1.45fr 1fr 1fr;gap:16px}
.result b{font-size:clamp(21px,2.8vw,32px);font-weight:600;display:block;letter-spacing:-.03em}
.result span{color:#c1e9d4;font-size:14px}.result div:first-child b{color:#bdec96}
small{display:block;color:#405b60;margin:7px 0 21px}.key{font-size:13px;color:#42616b}.key i{display:inline-block;height:10px;width:15px;margin-left:9px}
.panel{background:white;border:1px solid #d3ded7;border-radius:10px;padding:12px;margin:6px 0 15px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:right;padding:7px 9px;border-bottom:1px solid #e3e9e4}th{color:#486261;font-weight:600}tr:last-child td{border:0}
td:first-child,th:first-child{text-align:left}td:nth-child(2){white-space:nowrap}.bar{width:26%}.bar span{display:block;height:6px;margin:3px 0;border-radius:0 2px 2px 0}
.cal{background:#03816e}.test{background:#7085b4}.picked{background:#e5f4df}.blocked{color:#876046}
tr button{font-weight:600;padding:3px 7px;font-size:14px}button[aria-pressed=true]{background:#143f42;color:white}
#samples strong{font-size:17px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}.pair .panel{padding:16px}
#samples p,.pair p{font-size:14px;margin-bottom:4px}.tip{font-size:14px;color:#36575a}
footer{border-top:1px solid #9daea1;margin-top:18px;padding-top:14px;font-size:13px}
@media(max-width:760px){main{padding:12px}.result{grid-template-columns:1fr 1fr;padding:12px;gap:8px}.result div:first-child{grid-column:span 2}
.bar,.decision{display:none}.panel{padding:5px}.pair{grid-template-columns:1fr;gap:0}td,th{padding:7px 3px;font-size:12px}tr button{font-size:12px;padding:4px}
select{max-width:70vw}header{letter-spacing:.7px}.key{display:none}}
</style></head>
<body><main>
<header><span>LEASH · OPTIMIZER</span><span>MNIST / 160 TEMPLATES</span></header>
<h1>Which program fits?</h1>
<p>Nine programs compute the same classifier. Change the work limit to see which ones qualify. The optimizer chooses by calibration time. The test results stay separate.</p>
<noscript>Enable JavaScript to replay the measurements in this file.</noscript>
<div class="toolbar"><label>Host<select id="host"><option value="local">Ubuntu · Slurm 5356</option><option value="hosted">GitHub · Ubuntu</option></select></label>
<label>Work limit<select id="cap"></select></label><button id="reset">Recorded budget</button></div>
<section class="result" aria-live="polite">
<div><span id="mode"></span><b id="winner"></b></div><div><span>Eligible schedules</span><b id="eligible"></b></div>
<div><span>Test median</span><b id="time"></b></div>
</section><small id="verdict"></small>
<div class="line"><h2>01 &nbsp; Compare implementations</h2><div class="key">Shorter is faster <i class="cal"></i> Calibration <i class="test"></i> Test</div></div>
<div class="panel"><table><thead><tr><th>Schedule</th><th>Bound<br>ticks</th><th class="bar">Process time</th><th>Calibrate<br>ms</th><th>Test<br>ms</th><th class="decision">Decision</th></tr></thead><tbody id="ranking"></tbody></table></div>
<p class="tip">Select a schedule to inspect its trials. Full visits every pixel. Rows starts at the top. Middle starts at the center. The number gives pixels per loop iteration. Gray dashes mean no timing was collected.</p>
<div class="pair">
<section><h2>02 &nbsp; Individual launches</h2><div id="samples" class="panel"></div></section>
<section><h2>03 &nbsp; Cost of searching</h2><div id="cost" class="panel"></div></section>
</div>
<h2>04 &nbsp; Move the distinguishing pixel</h2><p id="stress"></p>
<footer>Each launch includes training, prediction, streams, process startup and the work meter. The selection data uses training images as queries. The test data uses 10,000 different queries after selection. Medians use three rounds. Time varies with machine load. Ticks count language statements and loop conditions. Smaller budgets replay eligibility using the original timings.</footer>
</main><script>
"use strict";
const data = __DATA__;
const $=id=>document.getElementById(id), number=n=>n.toLocaleString("en-US");
const ms=n=>(n/1e6).toFixed(3), med=rows=>rows.map(r=>r.ns).sort((a,b)=>a-b)[1];
function add(parent,kind,text,cls){
 const item=document.createElement(kind);
 if (text!==undefined) item.textContent=text;
 if (cls) item.className=cls;
 parent.append(item);return item;
}
let study, inspect;
function detail(name){
 const r=study.candidates[name],box=$("samples");box.replaceChildren();inspect=name;
 document.querySelectorAll("#ranking button").forEach(b=>b.setAttribute("aria-pressed",String(b.textContent===name)));
 add(box,"strong",name+" · "+number(r.bound)+" ticks");
 if (!r.trials.length){add(box,"p","The bound exceeds the recorded budget. This candidate was neither compiled nor timed.");return;}
 const times=rows=>rows.map(t=>ms(t.ns)).join(" · ")+" ms";
 add(box,"p","Calibration warmup "+times(r.trials.slice(0,1)));
 add(box,"p","Calibration "+times(r.trials.slice(1)));
 add(box,"p","Test "+times(study.tests[name]));
 add(box,"p","All outputs matched. Each test launch used "+number(study.tests[name][0].ticks)+" ticks.");
}
function update(){
 const cap=Number($("cap").value), recorded=cap===study.limit;
 const entries=Object.entries(study.candidates);
 const allowed=entries.filter(([,r])=>r.status==="verified" && r.bound<=cap);
 allowed.sort(([a,x],[b,y])=>x.median_ns-y.median_ns || x.bound-y.bound || a.localeCompare(b));
 const name=allowed[0]?.[0],time=n=>med(study.tests[n]);
 $("mode").textContent=recorded?"Selected on training data":"Projected selection";
 $("winner").textContent=name||"No fit";
 $("eligible").textContent=allowed.length+" of 9";
 $("time").textContent=name?ms(time(name))+" ms":"—";
 let explanation="The cheapest bound is "+number(Math.min(...entries.map(([,r])=>r.bound)))+" ticks.";
 if(name){
  const best=allowed.map(x=>x[0]).sort((x,y)=>time(x)-time(y))[0];
  explanation="Fastest eligible test median: "+best+" at "+ms(time(best))+" ms. "+
   (best===name?"The calibration choice also won on test.":"The calibration choice took "+((time(name)/time(best)-1)*100).toFixed(1)+"% longer.");
 }
 $("verdict").textContent=explanation;
 const table=$("ranking");table.replaceChildren();
 const longest=Math.max(...entries.flatMap(([key,r])=>r.trials.length?[r.median_ns,time(key)]:[0]));
 for (const [key,r] of entries){
  const eligible=cap>=r.bound,chosen=name===key;
  const tr=add(table,"tr",undefined,chosen?"picked":eligible?"":"blocked");
  const button=add(add(tr,"td"),"button",key);button.onclick=()=>detail(key);
  add(tr,"td",number(r.bound));const bars=add(tr,"td",undefined,"bar");
  if (r.trials.length){
   for(const [n,color] of [[r.median_ns,"cal"],[time(key),"test"]]) add(bars,"span",undefined,color).style.width=100*n/longest+"%";
   add(tr,"td",ms(r.median_ns));add(tr,"td",ms(time(key)));
  }else{add(tr,"td","—");add(tr,"td","—");}
  add(tr,"td",chosen?"Selected":eligible?"Fits":"Over limit","decision");
 }
 detail(name||"full-14");
 const cost=$("cost");cost.replaceChildren();
 add(cost,"strong",(study.time/1e9).toFixed(2)+" s to select "+study.chosen);
 for(const baseline of ["full-1","middle-4","full-14"]){
  const delta=time(baseline)-time(study.chosen);
  add(cost,"p",baseline+" · "+(delta>0?Math.ceil(study.time/delta)+" uses to cover the search":"no measured savings"));
 }
 add(cost,"p","These estimates use the recorded budget and test medians. They exclude creating the calibration data.");
 $("stress").textContent="The recorded winner "+study.chosen+" returned all 135,440 expected bytes in both synthetic cases. Row 13 used "+
  number(study.stress.first.ticks)+" ticks. Row 27 used "+number(study.stress.last.ticks)+" ticks.";
}
function init(){
 study=data[$("host").value];$("cap").replaceChildren();
 const bounds=Object.values(study.candidates).map(r=>r.bound).filter(b=>b<=study.limit);
 for(const cap of [...new Set([Math.min(...bounds)-1,...bounds,study.limit])].sort((a,b)=>a-b)){
  add($("cap"),"option",number(cap)+" ticks").value=cap;
 }
 $("cap").value=study.limit;update();
}
$("host").onchange=init;$("cap").onchange=update;$("reset").onclick=init;init();
</script></body></html>
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    data, baseline = {}, None
    for name in ("hosted", "local"):
        checked = replay(args.folder / name)
        if baseline is not None and baseline != checked:
            raise ValueError("the two runs disagree")
        baseline = checked
        data[name] = load(args.folder / name)
    payload = json.dumps(data, separators=(",", ":"), allow_nan=False).replace("<", r"\u003c")
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_bytes(PAGE.replace("__DATA__", payload).encode("utf-8"))


if __name__ == "__main__":
    main()

"""Explore matched compiler trials and four-language measurements offline."""
from pathlib import Path
import json
import sys

from performance import performance

PAGE = r"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<title>Leash / Four languages, twenty workloads</title>
<style>
:root{--paper:#f7f6f0;--ink:#102f33;--green:#076555;--mint:#bfe990;--slate:#475c69;--line:#d2dcd6;--rust:#99521a}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.45 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{margin:auto;max-width:1190px;padding:25px 28px}header,.hrow,.controls{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
header{color:var(--green);border-bottom:1px solid #a2b4a9;padding-bottom:16px;font:bold 12px monospace;letter-spacing:1.6px}
h1{font:normal clamp(2rem,5vw,3.8rem)/1.02 Georgia,serif;letter-spacing:-.045em;margin:30px 0 10px}
p{max-width:86ch;color:var(--slate);margin:8px 0 15px}h2{font-size:20px;margin:16px 0 8px;letter-spacing:-.025em}
button,select{cursor:pointer;font:inherit;color:inherit}select{border-radius:7px;padding:8px;background:white;border:1px solid #a4bcb8;margin-left:5px}
button:focus-visible,select:focus-visible{outline:3px solid #df9733;outline-offset:2px}
.controls{margin:18px 0 10px;font-size:14px;font-weight:600;justify-content:flex-start;gap:20px}
#hardware{font:12px/1.5 monospace;color:var(--slate);margin-bottom:16px}
.summary{background:#073d40;color:white;padding:20px;border-radius:12px;display:grid;grid-template-columns:1.4fr 2fr;gap:24px}
#ratio{font:normal 38px Georgia,serif;color:var(--mint);display:block}
#weight,.hint{font-size:13px}#weight{color:#c6d7ce}
.key{display:flex;justify-content:space-between;gap:12px;font-size:14px}
#bands{height:23px;display:flex;background:#a7b6bb;border-radius:4px;overflow:hidden;margin:10px 0}
#bands span{display:block}#bands span:first-child{background:var(--mint)}#bands span:last-child{background:#f7b577}
small{display:block;margin:8px 0 15px;font-size:13px;color:var(--slate)}
nav{display:flex;gap:5px;flex-wrap:wrap;margin:15px 0 12px}
nav button{background:white;border:1px solid #bdcdca;border-radius:6px;padding:7px 13px;font-size:14px}
nav button[aria-pressed=true]{background:var(--ink);border-color:var(--ink);color:white}
#help{font-size:14px;max-width:none}
.box{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:white}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:right;padding:7px 12px;border-bottom:1px solid #e5ebe8}
th{font-weight:650;background:#edf1eb;color:var(--slate);font-size:13px}tr:last-child td{border:0}
td:first-child,th:first-child{text-align:left}#matrix td:nth-child(2){font-weight:680;color:#075f54;background:#f4f9f6}
#matrix .active td{background:#ecf5e1}#matrix button{border:none;background:none;padding:3px 0;font-weight:570;text-align:left;display:flex;align-items:center;gap:7px}
#matrix button::before{display:inline-block;content:"+";color:var(--green);width:12px;font:bold 15px monospace}
#matrix button[aria-expanded=true]::before{content:"−"}
.tag{display:inline-block;border-radius:5px;padding:3px 7px;white-space:nowrap;background:#eef0ef;font-size:12px;color:#475c6c}
.faster{color:#064537;background:#dbf1c6}.slower{color:#813d0a;background:#fce5cf}
.digest{font:12px/1.6 monospace;overflow-wrap:anywhere;color:var(--slate)}
#matrix .details>td{background:#fafbf7;padding:18px;border-bottom:1px solid #aec3b6}
.caption{display:block;color:#4d626a;margin:4px 0 9px;font-size:13px}
.variants{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin:8px 0}
.variant{padding:10px;background:#e9efea;border-radius:6px;color:#3e5958}
.variant b{display:block;font-size:17px;font-weight:650;color:var(--ink)}
.variant:last-child{background:#daefcf}
@media(max-width:650px){.variants{grid-template-columns:repeat(2,minmax(0,1fr))}.variant b{font-size:14px}}
.raw{font-size:13px;margin:10px 0;color:#314e54}.raw th,.raw td{padding:5px 7px}
#matrix .raw td:nth-child(2){background:transparent;font-weight:400;color:var(--slate)}
.runbar{border-radius:3px;height:7px;background:#087364;min-width:2px}
footer{color:var(--slate);font-size:13px;padding:12px 0}footer p{max-width:none}
#matrix .card{display:grid;grid-template-columns:80px minmax(0,1fr) 110px;align-items:center;gap:12px;margin:6px 0}
.card span:last-child{text-align:right}.card:nth-child(even) .runbar{background:#7388a0}
@media(max-width:790px){main{padding:14px}.summary{grid-template-columns:1fr;gap:10px;padding:15px}
header{letter-spacing:.5px;font-size:10px}h1{margin-top:22px}.controls{gap:8px}nav button{padding:5px 8px;font-size:13px}
#matrix td,#matrix th{padding:7px 4px;font-size:12px}.outcome{display:none}
#matrix .details>td{padding:10px}.raw{display:block;overflow-x:auto;max-width:calc(100vw - 52px)}
#matrix button{gap:1px}.key{font-size:13px}.card{gap:6px}#matrix .card{grid-template-columns:50px auto 84px}}
@media(max-width:520px){.units{display:none}#matrix{table-layout:fixed}#matrix th:first-child{width:32%}
#matrix th,#matrix td{font-size:11px;padding:6px 2px}#matrix button{display:block;overflow-wrap:anywhere}
#matrix .raw th:first-child{width:auto}#matrix .raw td,#matrix .raw th{padding:5px 7px}
#matrix button::before{width:11px}.key{gap:5px}#matrix .details>td{padding:10px}}
@media(max-width:375px){#matrix td{font-size:10px}.key{font-size:11px}}
</style></head>
<body><main>
<header><span>LEASH &nbsp; / &nbsp; BENCHMARKS</span><span>LINUX &nbsp; · &nbsp; 1 CPU</span></header>
<h1>Where does Leash save time?</h1>
<p>Compare the previous compiler (8e23e3c) with compact arrays and SIMD (f742196). Open a row for all eight rounds. Matrix, stencil and MNIST rows also show what each optimization contributed.</p>
<noscript>Enable JavaScript to read the samples stored inside this page.</noscript>
<div class="controls"><label>Machine <select id="host"><option value="local">Local Ubuntu · Slurm</option><option value="hosted">GitHub · Ubuntu</option></select></label>
<label>Compare Leash with <select id="peer"><option value="before">Previous Leash</option><option value="c">C</option><option value="rust">Rust</option><option value="lua">Lua 5.4</option></select></label></div>
<div id="hardware"></div>
<section class="summary" aria-live="polite">
<div><span id="headline"></span><strong id="ratio"></strong><span id="weight">Equal weight for each of the ten programs</span></div>
<div><div>Wall time across 20 workloads</div><div id="bands"></div><div class="key" id="counts"></div></div>
</section>
<small>Faster requires a median at least 5% lower and a win in seven or more of eight matched rounds. Other differences are marked unclear. The time ratio is a geometric mean, averaging variants within each program first.</small>
<p class="caption">C and Rust use 64-bit arrays in the main matrix and pointer tests. Open Matrix product or Chase · wide on the local machine to see how matching array widths changes the ranking.</p>
<h2>Explore the measurements</h2>
<nav id="tabs" aria-label="Measurements"></nav><p id="help"></p>
<div class="box"><table id="matrix"><thead><tr><th id="kind">Workload</th><th>Leash</th><th>C</th><th>Rust</th><th>Lua</th><th class="units" id="unit"></th><th class="outcome" id="decision"></th></tr></thead><tbody id="rows"></tbody></table></div>
<footer><p>Each runtime sample includes startup, input, computation and output. Original and optimized Leash alternate order across eight matched rounds. The separate four-language run puts each language twice in each position. The edge suite checks another 32 inputs per language. All medians exclude warmups.</p>
<p>Programs share algorithms and fixtures. Their runtimes, buffering and compiler checks differ. Leash counts work and checks integer arithmetic and array indices. Lua runs the source with its interpreter. Native executable sizes include different amounts of runtime code. These results apply to the implementations and hosts recorded here.</p></footer>
</main>
<script>
"use strict";
const hosts=__DATA__;
const langs=["leash","c","rust","lua"], labels={leash:"Leash",c:"C",rust:"Rust",lua:"Lua",before:"Previous",after:"Optimized"};
const $=key=>document.getElementById(key);
const number=(v,n=0)=>v.toLocaleString("en-US",{minimumFractionDigits:n,maximumFractionDigits:n});
const ms=t=>number(t/1e6,3);
const names={"wc/tiny":"Words · 1 KiB","wc/medium":"Words · 1 MiB","wc/large":"Words · 8 MiB","rle/long":"RLE · long runs","rle/alternating":"RLE · alternating","rle/random":"RLE · random","hist/zeros":"Histogram · zeros","hist/uniform":"Histogram · uniform","matmul/dense":"Matrix product","stencil/smooth":"Stencil · 64 passes","chase/l1":"Chase · small","chase/blocked":"Chase · blocked","chase/wide":"Chase · wide","fib/26":"Fibonacci · 26","fib/33":"Fibonacci · 33","sort/ordered":"Sort · ordered","sort/random":"Sort · random","sort/few":"Sort · 8 keys","centroid/train-test":"MNIST · train + test","classify/predict":"MNIST · predict"};
const modes={
 speed:["Speedup","ms","Matched wall times in milliseconds. Speedup divides the original median by the optimized median. Above 1× means faster. Wins count the rounds in which the optimized compiler finished first."],
 wall:["Wall time","ms","Median elapsed milliseconds. The last column compares Leash with the selected language. Open a row for the eight measured rounds and warmup."],
 cpu:["CPU time","ms","Median user and system CPU time combined. Values can be close to timer resolution on short runs."],
 rss:["Peak RSS","KiB","Median peak resident memory per fresh process. A dash means at least one sample was unavailable. This includes shared pages and runtime overhead."],
 rate:["Throughput","M units/s","Millions of workload units per second at the median elapsed time. Compare only within the same row. Fibonacci units refer to nodes in the mathematical recursion tree."],
 build:["Build time","ms","Median of four clean builds per program, in milliseconds. Lua needs no build. Its column shows a separate syntax check."],
 size:["File size","KiB","Size of the final unstripped executable or Lua source in KiB. Lua excludes the interpreter. Rust includes linked standard-library code."],
 lines:["Source lines","lines","Physical lines per standalone program, including comments. Style and formatting affect this measure."]};
let mode="speed", active="", lastPeer="c";
const narrow=matchMedia("(max-width:520px)"), compact=matchMedia("(max-width:790px)");
function add(parent,tag,text,cls){
 const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;
 parent.append(n);return n;
}
function fmt(v,key=mode){return v===null?"—":key==="lines"?number(v):key==="rate"&&v<0.01?v.toPrecision(3):number(v,["size","rss"].includes(key)?1:3)}
function details(cell,key,item,program,values,isBuild,peer){
 const paired=mode==="speed", keys=paired?["before","after"]:langs;
 const samples=paired?item.matched:isBuild?program.builds:item.runs;
 add(cell,"strong",key+" · "+modes[mode][0]);
 const maximum=Math.max(...Object.values(values).filter(x=>x!==null));
 for(const lang of keys){
  const row=add(cell,"div",undefined,"card");add(row,"span",labels[lang]);
  const val=values[lang], bar=add(add(row,"div"),"div",undefined,"runbar");
  bar.style.width=val===null?"0%":(val/maximum*100)+"%";
  add(row,"span",fmt(val)+" "+modes[mode][1]);
 }
 const layout=program.layout;
 if(layout.logical_bytes){
  add(cell,"span","Array storage · "+number(layout.logical_bytes)+" → "+number(layout.storage_bytes)+" bytes. All arithmetic retains 64-bit semantics.","caption");
 }
 if(!isBuild&&item.widths){
  add(cell,"strong","Follow-up · same array widths across languages");
  const table=add(cell,"table",undefined,"widths"), head=add(add(table,"thead"),"tr");
  for(const label of ["Storage","Leash","C","Rust"])add(head,"th",label);
  const body=add(table,"tbody");
  for(const [suffix,label] of [["64","64-bit"],["","Compact"]]){
   const row=add(body,"tr");add(row,"td",label);
   for(const lang of ["leash","c","rust"])add(row,"td",ms(item.widths[lang+suffix]));
  }
  add(cell,"span","Median milliseconds over 12 balanced rounds on the local CPU, separate from the suite. "+
    (key==="matmul/dense"?"Compact uses 16-bit inputs and a 32-bit product array.":"Compact uses 32-bit links and a 64-bit total."),"caption");
 }
 if(paired&&item.controls){
  add(cell,"strong","Separate experiment · compact arrays and explicit SIMD");
  const cards=add(cell,"div",undefined,"variants");
  for(const [code,label] of [["plain","Both off"],["simd","SIMD only"],["compact","Compact only"],["default","Both on"]]){
   const v=item.controls[code], card=add(cards,"div",label,"variant");
   add(card,"b",ms(v.median_ns)+" ms");
   add(card,"span",number(v.bss_bytes/1024,1)+" KiB BSS");
  }
  const same=item.controls.compact.sha256===item.controls.default.sha256;
  add(cell,"span","BSS measures zero-initialized static storage. GCC can vectorize any build. "+
    (same?"The compact-only and default binaries are identical here. Timing differences between them reflect run variation.":"The SIMD switch enables hand-written vector instructions for eligible distance loops."),"caption");
 }
 if(!isBuild){
  const t=paired?item.matched:item.comparisons[peer],p=labels[peer];
  const bound=program.bound?number(program.bound):"unknown";
  add(cell,"span",number(item.input_bytes)+" input bytes · "+number(item.output_bytes)+" output bytes · Leash used "+number(item.leash_ticks)+" ticks · static bound "+bound,"caption");
  add(cell,"span",paired?"Both compilers returned identical bytes and work counts. Optimized Leash won "+t.wins+" of 8 rounds.":"Leash had lower wall time in "+t.wins+" of 8 rounds against "+p+". Its median was "+t.ratio.toFixed(3)+"× the "+p+" time.","caption");
  if(paired&&item.io_speedup)add(cell,"span","Stream locking control · "+item.io_speedup.toFixed(2)+"× speedup from unlocked I/O alone in a separate matched run.","caption");
  add(cell,"div","Input SHA-256 · "+item.input_sha256,"digest");
  add(cell,"div","Output SHA-256 · "+item.output_sha256,"digest");
 }
 const raw=mode==="rss"||mode==="cpu";
 add(cell,"span",(isBuild?"Clean builds and Lua syntax checks":raw?modes[mode][0]:"Wall time")+" per launch · "+(mode==="rss"?"KiB":"ms"),"caption");
 const table=add(cell,"table",undefined,"raw"),head=add(add(table,"thead"),"tr"),body=add(table,"tbody");
 add(head,"th","Language");if(!raw)add(head,"th","Warmup");
 for(let i=1;i<=samples[keys[0]].wall_ns.length;i++)add(head,"th","R"+i);
 for(const lang of keys){
  const tr=add(body,"tr"),s=samples[lang];add(tr,"td",labels[lang]);if(!raw)add(tr,"td",ms(s.warmup_ns));
  const cells=mode==="rss"?s.rss_kib.map(x=>x?number(x):"—"):mode==="cpu"?s.cpu_us.map(x=>number(x/1000,3)):s.wall_ns.map(ms);
  for(const value of cells)add(tr,"td",value);
 }
 if(!raw)add(cell,"span","Median of measured launches only. On narrow screens scroll the table horizontally.","caption");
}
function render(){
 const data=hosts[$("host").value],peer=$("peer").value,env=data.environment,ratio=data.pairs[peer].ratio,counts=data.pairs[peer].counts;
 $("hardware").textContent=env.cpu+" · GCC "+env.gcc.split(" ").at(-1)+" · Rust "+env.rust.split(" ")[1]+" · "+env.lua.split("  ")[0];
 const paired=mode==="speed";
 $("headline").textContent=paired?"Previous time ÷ optimized time":"Leash wall time ÷ "+labels[peer]+" wall time";
 $("ratio").textContent=(paired?1/ratio:ratio).toFixed(3)+"×";
 const headings=paired?["Previous","Latest","Speedup","Wins"]:langs.map(k=>labels[k]);
 headings.forEach((t,i)=>$("matrix").tHead.rows[0].cells[i+1].textContent=t);
 $("bands").replaceChildren();$("counts").replaceChildren();
 const titles={faster:paired?"Optimized faster":"Leash faster",unclear:"Unclear",slower:labels[peer]+" faster"};
 for(const k of ["faster","unclear","slower"]){
  add($("bands"),"span").style.width=(counts[k]*5)+"%";add($("counts"),"span",titles[k]+" "+counts[k]);
 }
 for(const b of $("tabs").children)b.setAttribute("aria-pressed",String(b.dataset.mode===mode));
 $("help").textContent=modes[mode][2];
 const build=["build","size","lines"].includes(mode);
 $("kind").textContent=build?"Program":"Workload";$("unit").textContent="Unit";$("decision").textContent=paired?"Result":mode==="wall"?"vs "+labels[peer]:"";
 $("rows").replaceChildren();
 for(const [key,item] of Object.entries(build?data.programs:data.cases)){
  const prog=build?item:data.programs[item.program], row=add($("rows"),"tr",undefined,key===active?"active":"");
  const btn=add(add(row,"td"),"button",names[key]||key);
  btn.dataset.key=key;btn.setAttribute("aria-expanded",String(active===key));
  btn.onclick=()=>{active=active===key?"":key;render();Array.from($("rows").querySelectorAll("button")).find(b=>b.dataset.key===key).focus({preventScroll:true})};
  const values={};
  if(paired){
   const t=item.matched;
   for(const lang of ["before","after"]){
    values[lang]=t[lang].median_ns/1e6;add(row,"td",fmt(values[lang]));
   }
   add(row,"td",(1/t.ratio).toFixed(2)+"×");add(row,"td",t.wins+"/8");
  }else for(const lang of langs){
   const s=build?item.builds[lang]:item.runs[lang];
   const val=mode==="rate"?item.units*1000/s.median_ns:mode==="cpu"?s.median_cpu_us/1000:
     mode==="rss"?s.median_rss_kib:mode==="size"?s.bytes/1024:mode==="lines"?item.sources[lang]:s.median_ns/1e6;
   values[lang]=val;add(row,"td",narrow.matches&&val>=1000?number(val,mode==="lines"?0:1):fmt(val));
  }
  add(row,"td",mode==="rate"?"M "+item.unit+"/s":modes[mode][1],"units");
  const verdict=add(row,"td",undefined,"outcome");
  if(paired)add(verdict,"span",titles[item.matched.decision],"tag "+item.matched.decision);
  if(mode==="wall"){const result=item.comparisons[peer].decision;add(verdict,"span",titles[result],"tag "+result)}
  if(key===active){
   const cell=add(add($("rows"),"tr",undefined,"details"),"td");
   cell.colSpan=narrow.matches?5:compact.matches?6:7;
   details(cell,key,item,prog,values,build,peer);
  }
 }
}
for(const [key,config] of Object.entries(modes)){
 const btn=add($("tabs"),"button",config[0]);btn.dataset.mode=key;
 btn.onclick=()=>{mode=key;active="";$("peer").value=mode==="speed"?"before":lastPeer;render()};
}
for(const query of [narrow,compact])query.addEventListener("change",render);
$("host").onchange=render;
$("peer").onchange=()=>{
 if($("peer").value==="before"){mode="speed";active=""}
 else{lastPeer=$("peer").value;if(mode==="speed")mode="wall"}
 render();
};
render();
</script></body></html>
"""


if __name__ == "__main__":
    target = Path(sys.argv[1])
    summary = performance(target)
    payload = json.dumps(summary, separators=(",", ":"), allow_nan=False).replace("<", r"\u003c")
    (target / "benchmarks.html").write_bytes(PAGE.replace("__DATA__", payload).encode("utf-8"))

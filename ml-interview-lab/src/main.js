
const $ = selector=>document.querySelector(selector);
const app=$('#content'), modal=$('#modal');
const esc = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link=(url,label)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ${icon('external',15)}</a>`;
const paragraphs=s=>s.split(/\n\n?/).map(p=>`<p>${esc(p)}</p>`).join('');
const paths={
  arrow:'M4 12h16m-7-7 7 7-7 7',back:'M20 12H4m7 7-7-7 7-7',chevron:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',
  play:'M6 4v16l13-8Z',pause:'M8 5v14m8-14v14',check:'m4 12 5 5L20 6',close:'m6 6 12 12M18 6 6 18',
  book:'M12 6Q6 2 2 5v14q5-3 10 0 5-3 10 0V5Q17 2 12 6v13',
  layers:'m12 3 10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5',
  network:'M9 3h6v5H9zm3 5v4m-7 4v-4h14v4M2 16h6v5H2zm14 0h6v5h-6Z',
  game:'M8 6h8q4 0 5 5l1 6q-1 5-6-1H8q-5 6-6 1l1-6q1-5 5-5Zm-2 5h4m-2-2v4m7-1h.1m2-2h.1',
  target:'M12 2a10 10 0 1 0 .01 0M12 7a5 5 0 1 0 .01 0M12 12h.01',
  grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7Z',
  clock:'M12 3a9 9 0 1 0 .01 0M12 7v5l3 2',search:'M10 3a7 7 0 1 0 .01 0M15 15l6 6',
  save:'M5 21V4q0-1 1-1h12q1 0 1 1v17l-7-5Z',external:'M10 5H5q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-5M14 3h7v7m0-7L10 14',
  dice:'m4 3 15 1 2 2-1 14-2 1-14-1-1-2L4 3ZM8 8h.1m4 4h.1m4 4h.1',
  bulb:'M9 18q0-2-2-4a7 7 0 1 1 10 0q-2 2-2 4ZM10 21h4',
  list:'M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1',
  pen:'m16 4 4 4M3 21l5-1L21 7q1-1 0-2l-2-2q-1-1-2 0L4 16Z',
  chat:'M5 4h14q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 2-2Zm3 6h8m-8 4h4',
  refresh:'M4 10a8 8 0 1 1 1 7M4 4v6h6',shuffle:'M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3M3 18h2q3 0 5-4m4-4q2-4 5-4h2m-3-3 3 3-3 3',
  volume:'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8M19 5q7 7 0 14',
  mute:'M3 9h4l5-5v16l-5-5H3Zm13 1 5 5m0-5-5 5',code:'M7 7l-5 5 5 5m10-10 5 5-5 5m-4-13-3 16'
};
function icon(name,size=19) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
// Palette-indexed sprites keep the navigation crisp at small sizes.
const sprites={
 logo:['...nnnnnnnn...','..nwwwwwwwwn..','.nwppppppppwn.','.nppllllllppn.','nppnnnnnnnnppn','nppnwnnnnwnppn','nppnwnnnnwnppn','nppnwnnnnwnppn','nppnnnnnnnnppn','nppppppppppppn','nppnnppppnnppn','.nn..nnnn..nn.'],
 fire:['.....nn....','....nogn...','....noogn..','..n.nrogn..','.nongrooogn' .slice(0,11),'.nogoooogn.','nroooggoogn','nroooyyooon','nroooyyyoon','.nroyyyyyn.','.nrroyyyon.','..nnrrrnn..','....nnn....'],
 xp:['.....nnnn.','....nyyyn.','...nyyygn.','..nyyygn..','.nyyyyggnn','nyyyyyyygn','nnnngyygn.','...nyygn..','..ngygn...','..nygn....','.ngn......','.nn.......'],
 trophy:['..nnnnnnnnn..','nnnyyyyyyynnn','nynwyyyyggnyn','nynwyyyyggnyn','.nnyyyyyggnn.','..ngyyygggn..','...ngggggn...','....nnynn....','.....nyn.....','...nnngnnn...','..nyyyyyygn..','..nnnnnnnnn..'],
 avatar:['.......nnn......','......npppn.....','......nllpn.....','.......nnn......','........n.......','....nnnnnnnn....','...nwwwwwwwln...','..nwwwwwwwwlln..','.nnwnnnnnnnnlnn.','nppnnbnnnnbnnppn','nppnnbnnnnbnnppn','nppnnnnnnnnnnppn','.nnwwwwwwwwllnn.','...nnllllllnn...','....nnnnnnnn....','...nppwwwwppn...'],
 heart:['.nnn..nnn.','nrrrnnrrrn','nrwrrrrrrn','nrrrrrrrrn','.nrrrrrrn.','..nrrrrn..','...nrrn...','....nn....']
};
function pixel(name,w=22) {
  const colors={n:'#191836',w:'#fff',l:'#cdbaff',b:'#50e5f7',p:'#8255ff',o:'#ff8e26',y:'#ffda39',g:'#eda025',r:'#fc505f'};
  const rows=sprites[name];
  const rects=rows.map((row,y)=>[...row].map((c,x)=>colors[c]?`<path fill="${colors[c]}" d="M${x} ${y}h1v1h-1z"/>`:'').join('')).join('');
  return `<svg class="pixel" aria-hidden="true" shape-rendering="crispEdges" viewBox="0 0 ${rows[0].length} ${rows.length}" width="${w}" height="${Math.round(w*rows.length/rows[0].length)}">${rects}</svg>`;
}
const tracks=[
 ['Foundations','ML Foundations','Probability, clustering and model evaluation','#ece6ff','#7952ef'],
 ['Coding','ML Coding','Algorithms, tensors and clean implementations','#d9f7f2','#159481'],
 ['Deep learning','Deep Learning','Attention, training and neural networks','#ffe4ed','#e45387'],
 ['Systems','ML Systems','Serving, scaling and production trade-offs','#e0edff','#3d81e7'],
 ['Research','Research','Experiments, objectives and reinforcement learning','#fff1d6','#e59419'],
 ['Behavioral','Behavioral','Teamwork, communication and ownership','#ecf7d9','#78ab33']
];
const byId=id=>rounds.find(q=>q.id===id);
const trackIndex=c=>tracks.findIndex(t=>t[0]===c);
const art=(i,sz=94)=>`<span aria-hidden="true" class="art" style="--art:${sz}px;background-position:${i%3*50}% ${Math.floor(i/3)*100}%"></span>`;
const key='mlquest.v1';
let stored=true;
function restore(){try{return JSON.parse(localStorage.getItem(key))||{}}catch{stored=false;return {}}}
const state={work:{},saved:[],wins:{},missed:[],quizzes:0,days:[],reminder:null,...restore()};
if(!Array.isArray(state.missed))state.missed=[];
function save(){try{localStorage.setItem(key,JSON.stringify(state))}catch{stored=false}}
const xp=q=>({Easy:30,Medium:50,Hard:80})[q.difficulty];
const done=q=>!!state.work[q.id]?.done;
const totalXP=()=>rounds.reduce((acc,q)=>acc+(done(q)?xp(q):0)+(state.wins[q.id]?10:0),0);
function day(d=new Date()){return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000}
function streak(){let d=day(),s=0;if(!state.days.includes(d))d--;while(state.days.includes(d--))s++;return s}
function award(){if(!state.days.includes(day()))state.days.push(day());save();topbar()}
let toastTimer;
function toast(text){clearTimeout(toastTimer);$('#notice').textContent=text;$('#notice').classList.add('up');toastTimer=setTimeout(()=>$('#notice').classList.remove('up'),2600)}
function go(route){if(modal.open) modal.close();if(location.hash==='#'+route)render();else location.hash=route}
function openModal(title,html){
  modal.innerHTML=`<div class="row between"><h2 id="modal-title">${esc(title)}</h2><button class="square" onclick="modal.close()" aria-label="Close">${icon('close')}</button></div>`+html;
  if(!modal.open)modal.showModal();
}
modal.addEventListener('click',e=>{if(e.target===modal && !e.target.getBoundingClientRect().toJSON().width)return;
  const b=modal.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)modal.close()});
function profile(){
  const n=rounds.filter(done).length;
  openModal('Your progress',`<div class="profile row"><span class="avatar">${pixel('avatar',48)}</span><div><h3>Level ${1+Math.floor(totalXP()/250)}</h3>${totalXP()} XP · ${250-totalXP()%250} to next level</div></div>
    <div class="progress"><i style="width:${totalXP()%250/2.5}%"></i></div>
    <p>${n} of ${rounds.length} rounds completed · ${state.quizzes} quizzes finished · ${streak()} day streak</p>
    <p class="muted">Complete an interview round or get a quiz answer right to extend your streak. Each round and each quiz question awards XP once.</p>
    <div class="row" style="flex-wrap:wrap;margin:14px 0"><button class="btn" onclick="go('bank/saved')">${icon('save')} Saved questions (${state.saved.length})</button><button class="btn" onclick="go('weekly')">${icon('clock')} Weekly Plan &amp; Email Reminders</button></div>
    <label class="setting"><input type="checkbox" onchange="motion(this.checked)" ${quiet()?'checked':''}> Reduce motion</label>
    <p class="muted">${stored?'Notes and progress stay in this browser. Keep a copy of your notes before moving the file or clearing browser data.':'Storage unavailable. Progress lasts until you reload this page.'}</p>
    <button class="btn small" onclick="exportNotes()">Download notes (.md)</button>`);
}
function exportNotes(){
 const notes=rounds.filter(q=>state.work[q.id]).map(q=>{
  const w=state.work[q.id]; return `## ${q.title}\n\n${q.prompt}\n\n`+q.stages.map((s,i)=>`### ${s.name}\n\n${w.notes[i]||''}\n\n`).join('')+`### Follow-up\n\n${w.final||''}\n\n[Reference](${q.url})`;
 });
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['# MLQuest practice notes\n\n'+notes.join('\n\n')],{type:'text/markdown'}));a.download='mlquest-notes.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
const quiet=()=>state.quiet??matchMedia('(prefers-reduced-motion: reduce)').matches;
function motion(value){state.quiet=value;document.body.classList.toggle('still',value);save();if($('#motion'))$('#motion').innerHTML=icon(value?'play':'pause',16)}
function topbar(){
 const nav=[['home','grid','Practice'],['quiz','game','Quiz Arena'],['design','network','System Design'],['notes','book','Field Notes']];
 const page=location.hash.slice(1).split('/')[0];
 $('#top').innerHTML=`<a class="brand" href="#home">${pixel('logo',37)}<span>ML<span>Quest</span></span></a>
 <nav aria-label="Main">${nav.map(([p,i,t])=>`<a href="#${p}" ${p===(['quiz','design','notes'].includes(page)?page:'home')?'aria-current="page"':''}>${icon(i)}${t}</a>`).join('')}</nav>
 <button class="stats row" onclick="profile()" aria-label="Your progress and settings"><span title="Day streak">${pixel('fire',19)}${streak()}</span><span>${pixel('xp',18)}${totalXP()} XP</span><span class="avatar">${pixel('avatar',32)}</span>${icon('down',15)}</button>`;
}
function meta(q,showXP=false){
 return `<div class="meta row"><span class="row"><i class="bars ${q.difficulty}"><i></i></i>${q.difficulty}</span><span class="row">${icon('clock',17)}${q.minutes} min</span>${showXP?`<span class="row">${pixel('xp',15)}${done(q)?'Earned ':'+'}${xp(q)} XP</span>`:''}</div>`;
}
function home(){
 const pick=byId(state.pick)||(byId('nucleus'));
 const q=state.pickDay===day()&&state.pick?pick:rounds[(day()- (state.firstDay??day())+rounds.length*10000)%rounds.length];
 if(!state.firstDay){state.firstDay=day();save()}
 const recent=rounds.filter(q=>state.work[q.id]&&!done(q)).sort((a,b)=>state.work[b.id].when-state.work[a.id].when)[0];
 app.innerHTML=`<section class="hero ${q.title.length>22?'wide':''}">
 <div class="sparkles" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
 <div class="hero-copy"><span class="daily">${pixel('trophy',21)} ${state.pickDay===day()&&state.pick?'RANDOM PICK':'DAILY CHALLENGE'}</span>
 <h1>${esc(q.title)}</h1>${meta(q,true)}
 <div class="row actions"><button class="btn primary" onclick="go('round/${q.id}')">${done(q)?'Review challenge':state.work[q.id]?'Resume challenge':'Start challenge'} ${icon('arrow')}</button>
 <button class="btn secondary" onclick="randomPick('${q.id}')">${icon('shuffle')} Shuffle</button></div></div>
 <button id="motion" onclick="motion(!quiet())" aria-label="Toggle motion" title="Toggle motion">${icon(quiet()?'play':'pause',16)}</button></section>
 ${recent&&recent.id!==q.id?`<button class="resume panel row between" onclick="go('round/${recent.id}')"><span>Resume &nbsp; <b>${esc(recent.title)}</b></span>${icon('arrow')}</button>`:''}
 <div class="section-top row between"><h2>Practice tracks</h2><button class="textbtn" onclick="go('bank')">All questions (${rounds.length}) ${icon('arrow',18)}</button></div>
 <div class="tracks">${tracks.map(([cat,name,description,bg,color],i)=>{
    const pool=rounds.filter(q=>q.category===cat),n=pool.filter(done).length;
    return `<button class="track panel" style="--tone:${bg};--accent:${color}" onclick="go('bank/${i}')">
    <span class="track-copy"><strong>${name}</strong><span>${description}</span></span>${art(i,112)}
    <span class="track-progress"><span class="progress"><i style="width:${n/pool.length*100}%"></i></span><b>${n} / ${pool.length}</b></span></button>`}).join('')}</div>
 <button class="resume panel row between" style="margin-top:24px" onclick="go('weekly')"><span><b>Weekly study pack &amp; email reminders</b> &nbsp;<span class="muted">4 curated rounds + 1 C4 case + 1 quiz sprint · Reminders ${state.reminder?.enabled?'ON':'OFF'}</span></span>${icon('arrow')}</button>`;
}
function randomPick(previous){
 const choices=rounds.filter(q=>q.id!==previous&&!done(q));
 const pool=choices.length?choices:rounds.filter(q=>q.id!==previous);
 state.pick=pool[Math.floor(Math.random()*pool.length)].id;state.pickDay=day();save();home();
}
function toggleSave(id,button){
 const add=!state.saved.includes(id);
 state.saved=add?[...state.saved,id]:state.saved.filter(s=>s!==id);save();
 button.setAttribute('aria-pressed',add);toast(add?'Added to saved questions':'Removed from saved questions');
 if($('#filter')?.value==='saved')listBank()
}
function bookmark(q){return `<button class="square bookmark" aria-label="Save question" title="Save question" aria-pressed="${state.saved.includes(q.id)}" onclick="toggleSave('${q.id}',this)">${icon('save')}</button>`}
const back=(route,label)=>`<button class="back" onclick="go('${route}')">${icon('back',17)} ${esc(label)}</button>`;
function bank(filter=''){
 app.innerHTML=`${back('home','Practice')}<h1>Question bank</h1>
 <div class="row filters">${search('Search questions','listBank()')}
 <select id="track" aria-label="Track" onchange="listBank()"><option value="">All tracks</option>${tracks.map((t,i)=>`<option ${filter===String(i)?'selected':''} value="${i}">${t[1]}</option>`).join('')}</select>
 <select id="level" aria-label="Difficulty" onchange="listBank()"><option value="">All levels</option><option>Easy</option><option>Medium</option><option>Hard</option></select>
 <select id="filter" aria-label="Status" onchange="listBank()"><option value="">All questions</option><option ${filter==='saved'?'selected':''} value="saved">Saved</option><option value="started">In progress</option><option value="complete">Completed</option><option value="new">Unseen</option></select></div><div id="results"></div>`;
 listBank()
}
function search(placeholder,oninput){return `<label class="search row">${icon('search')}<input id="search" type="search" placeholder="${placeholder}" aria-label="${placeholder}" oninput="${oninput}"></label>`}
function listBank(){
 const f=$('#filter').value,t=$('#track').value,d=$('#level').value,s=$('#search').value.trim().toLowerCase();
 const list=rounds.filter(q=>(!d||q.difficulty===d)&&(!t||q.category===tracks[t][0])&&(!f||({saved:state.saved.includes(q.id),started:state.work[q.id]&&!done(q),complete:done(q),new:!state.work[q.id]})[f])&&[q.prompt,q.title,q.scenario,q.category].join(' ').toLowerCase().includes(s));
 $('#results').innerHTML=`<p class="muted" role="status">${list.length} question${list.length===1?'':'s'}${list.length?'':' match these filters. Try another track or status.'}</p>`+list.map(q=>`<div class="qrow row panel"><button class="row" onclick="go('round/${q.id}')">${art(trackIndex(q.category),56)}<span><b>${esc(q.title)}</b><small>${esc(q.category)}${done(q)?' · Completed':state.work[q.id]?' · In progress':''}</small></span>${meta(q)}</button>${bookmark(q)}</div>`).join('')
}
const reportedDrills=['workers','leakage','cache','threshold','nucleus','packing','music','workers','grpo','experiment','pairs','disagreement','kmeans','experiment','rag','clone','music','pairs','ddp','regularization','ddp','clone','kmeans','nan','disagreement','eta','clone','eta','cache','music'];
function notes(){
 app.innerHTML=`<div class="eyebrow">Interview research</div><h1>Field notes</h1><p class="intro">Firsthand accounts and hiring guides. Outcomes are self-reported. Years and locations describe each account or search. Expand a story to try an original exercise.</p>
 <div class="row filters">${search('Search companies, people or topics','showNotes()')}<select aria-label="Source type" id="kind" onchange="showNotes()"><option value="">All sources</option><option value="Interview">Interviews</option><option value="Guide">Guides</option></select>
 <select id="outcome" aria-label="Outcome" onchange="showNotes()"><option value="">All outcomes</option><option value="yes">Offer or joined</option><option value="no">No offer</option><option value="other">Undisclosed</option></select></div><div id="results"></div>`;showNotes()
}
function showNotes(){
 const s=$('#search').value.trim().toLowerCase(), f=$('#kind').value, o=$('#outcome').value;
 const visible=reports.filter(r=>(!f||r.kind===f)&&(!o||o===(r.kind==='Guide'?'guide':r.outcome.startsWith('No offer')?'no':r.outcome.includes('undisclosed')?'other':'yes'))&&Object.values(r).join(' ').toLowerCase().includes(s));
 $('#results').innerHTML=`<p class="muted" role="status">${visible.length} of ${reports.length} entries${visible.length?'':' · Try changing your search or filters'}</p>`+visible.map(r=>{
  const q=byId(reportedDrills[reports.indexOf(r)]);
  return `<details class="panel story"><summary><span><small>${esc(r.company)} · ${esc(r.location)} · ${esc(r.year)}</small><strong>${esc(r.title)}</strong><span class="muted">${esc(r.author)} · ${esc(r.role)}</span></span><span class="tag">${esc(r.outcome)}</span>${icon('chevron')}</summary>
  <div class="story-body">${paragraphs(r.story)}<div class="row chips">${r.topics.map(x=>`<span class="tag">${esc(x)}</span>`).join('')}</div><p>${link(r.url,'Read the source')}</p><div class="coach"><h3>Try this yourself</h3><p>${esc(r.lesson)}</p><button class="btn small" onclick="go('round/${q.id}')">Practice ${esc(q.title)} ${icon('arrow',16)}</button></div></div></details>`
 }).join('')
}
let cleanups=[];
function render(){
 if(location.hash==='#content'){app.focus();return}
 if(modal.open)modal.close();
 cleanups.splice(0).forEach(fn=>fn());
 topbar();document.body.classList.toggle('still',quiet());
 const [route,id,...args]=location.hash.slice(1).split('/');
 document.title='MLQuest · '+({round:byId(id)?.title,bank:'Question bank',quiz:'Quiz Arena',notes:'Field Notes',design:'System Design',weekly:'Weekly Plan'}[route]||'ML interview practice');
 if(route==='bank')bank(id);
 else if(route==='round'&&byId(id))roundView(byId(id));
 else if(route==='notes')notes();
 else if(route==='quiz')arena();
 else if(route==='weekly')weeklyView();
 else if(route==='design')design(id,...args);
 else home();
 window.scrollTo(0,0);app.focus({preventScroll:true})
}


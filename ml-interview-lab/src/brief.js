// Problem statements are visible without consulting a hint or an answer.
// Only authored prose is parsed. Code, fixtures and drafts are always text.
function questionBrief(q) {
  const {core,start,given,deliver,example,check}=q.brief;
  const warmup=check?`<div class="qb-choices" role="group" aria-labelledby="qb-start">
    ${check.options.map((option,i)=>`<button type="button" data-check="${i}" aria-pressed="false">${esc(option)}</button>`).join('')}
    </div><p class="qb-feedback" role="status"></p>`:'';
  const requirements=(title,lines)=>`<div><h3>${title}</h3><ul>${lines.map(s=>`<li>${richText(s)}</li>`).join('')}</ul></div>`;
  const code=example?`<aside class="qb-example" aria-label="Example case">
    <div class="qb-case-title">${icon('code',18)} Example case</div>
    <div class="qb-io"><span>Input</span><pre>${esc(example.input)}</pre></div>
    <div class="qb-io"><span>Expected behavior</span><pre>${esc(example.output)}</pre></div>
    <details data-study><summary>Why this result? ${icon('down',15)}</summary><p>${richText(example.why)}</p></details>
  </aside>`:'';
  return `<section class="panel round-brief ${example?'qb-coding':''}" aria-label="Problem statement">
    <div class="qb-main">
      <div class="qb-story">
        <div class="eyebrow">Scenario</div><div class="round-scenario-text">${paragraphs(q.scenario)}</div>
        <div class="qb-prompt"><div class="eyebrow">Your task</div><p class="round-prompt-text">${richText(q.prompt)}</p></div>
      </div>
      ${code||`<aside class="qb-concept"><div class="eyebrow">${icon('target',16)} Core idea</div><p>${richText(core)}</p></aside>`}
    </div>
    ${example?`<div class="qb-contract">${requirements('What you get',given)}${requirements('What to produce',deliver)}</div>`:''}
    <div class="qb-actions">
      <div class="qb-think" data-study>${icon('bulb',21)}<div><strong>Think first</strong><p id="qb-start">${richText(start)}</p>${warmup}</div></div>
      <div class="qb-buttons">
        <button class="btn primary small" data-brief-practice></button>
        <button class="btn small" data-study data-brief-watch>${icon('play',15)} See it in motion</button>
      </div>
    </div>
  </section>`;
}

function draftPanel(q) {
  if(!q.brief.starter)return '';
  return `<aside class="qb-editor" aria-label="Python practice">
    <div class="qb-editor-title">
      <label for="qb-code">${icon('code',16)} ${['debug-transformer','debug-rmsnorm','leakage'].includes(q.id)?'Code to debug':'Starter code'}</label>
      <button type="button" data-copy-draft>Copy</button>
    </div>
    <textarea id="qb-code" aria-describedby="qb-editor-note" rows="${Math.min(22,Math.max(11,q.brief.starter.split('\n').length+1))}" autocapitalize="off" spellcheck="false" autocomplete="off" autocorrect="off" wrap="off"></textarea>
    <div class="qb-editor-note" id="qb-editor-note">
      <span>Python draft · No execution</span><span data-draft-status aria-live="polite"></span>
    </div>
    <details><summary>Original code ${icon('down',16)}</summary>
      <pre>${esc(q.brief.starter)}</pre>
      <button data-copy-original>Copy original</button>
    </details>
  </aside>`;
}

function bindBrief(root,q,work,persist,copy) {
  const find=s=>root.querySelector(s);
  const walk=find('.round-walkthrough');
  const stage=find(scenes[q.id]?'[data-stage]':'[data-trace]');
  const lab=find('.round-lab-slot');
  const practice=find('[data-brief-practice]');
  const editor=find('#qb-code');
  // Move the existing workspace, preserving its controls and handlers.
  if(editor){
    const check=q.brief.check;
    const choices=root.querySelectorAll('[data-check]');
    const feedback=find('.qb-feedback');
    choices.forEach((button,i)=>button.onclick=()=>{
      const right=i===check.correct;
      choices.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
      feedback.dataset.right=String(right);
      feedback.textContent=(right?'Correct. ':'Try again. ')+check.feedback[i];
    });
    find('.round-brief').after(walk);
    editor.value=work.draft??q.brief.starter;
    const status=find('[data-draft-status]');
    status.textContent=work.draft!=null&&stored?'Saved locally':'';
    editor.oninput=()=>{
      work.draft=editor.value;
      persist();
      status.textContent=stored?'Saved locally':'Storage unavailable';
    };
    // Preserve indentation when adding lines while keeping Tab available
    // for keyboard navigation.
    editor.onkeydown=e=>{
      if(e.key!=='Enter'||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
      const before=editor.value.slice(0,editor.selectionStart).split('\n').pop();
      const indent=before.match(/^[ \t]*/)[0]+(before.trimEnd().endsWith(':')?'    ':'');
      if(!indent)return;
      e.preventDefault();
      editor.setRangeText('\n'+indent,editor.selectionStart,editor.selectionEnd,'end');
      editor.dispatchEvent(new Event('input',{bubbles:true}));
    };
    find('[data-copy-draft]').onclick=e=>copy(editor.value,e.currentTarget);
    find('[data-copy-original]').onclick=e=>copy(q.brief.starter,e.currentTarget);
  }
  const jump=el=>{
    el.tabIndex=-1;
    el.focus({preventScroll:true});
    el.scrollIntoView({behavior:quiet()?'auto':'smooth',block:'start'});
  };
  practice.onclick=()=>jump(walk);
  const resume=document.createElement('button');
  resume.type='button';
  resume.className='textbtn qb-resume';
  resume.onclick=()=>{
    if(stage.classList.contains('cs-large'))stage.querySelector('.cs-full').click();
    jump(walk);
  };
  if(scenes[q.id])stage.append(resume);
  find('[data-brief-watch]').onclick=()=>jump(stage);
  const nav=document.createElement('div');
  nav.className='qb-links';
  nav.dataset.study='';
  nav.innerHTML=`<button class="textbtn" data-back-question>${icon('back',16)} Review the question</button>
    <button class="textbtn" data-review-example>${icon('play',15)} See it in motion</button>`;
  walk.prepend(nav);
  nav.querySelector('[data-back-question]').onclick=()=>jump(find('.round-brief'));
  nav.querySelector('[data-review-example]').onclick=()=>jump(stage);
  // Lab panels may disclose the algorithm. Keep prompts, supplied examples
  // and editable code available during a mock.
  const hasLab=!lab.hidden;
  return {
    stageLabel(){
      resume.innerHTML=`${icon(editor?'back':'down',16)} Go to stage ${work.stage+1} · ${richText(q.stages[work.stage].name)}`;
      practice.innerHTML=`${work.stage?'Continue at':'Start'} stage ${work.stage+1} ${icon('arrow',16)}`;
    },
    mock(active){
      root.querySelectorAll('[data-study]').forEach(el=>{el.hidden=active});
      lab.hidden=active||!hasLab;
    }
  };
}


// Only authored content is parsed. User notes, URLs, examples of program output
// and source listings go through esc() or textContent unchanged.
function tex(source, display=false) {
  const expression=String(source).trim();
  const markup=katex.renderToString(expression,{
    displayMode:display,output:'htmlAndMathml',throwOnError:false,trust:false,strict:'warn'
  });
  return `<span class="eq${display?' eq-block':''}">${markup}</span>`;
}
function richText(value,plain=esc,formula=tex,code=s=>`<code class="eq-code">${esc(s)}</code>`) {
  const s=String(value??'');
  let html='',last=0;
  for(const match of s.matchAll(/`([^`\n]+)`|\\\((.+?)\\\)|\\\[([\s\S]+?)\\\]/g)){
    html+=plain(s.slice(last,match.index));
    html+=match[1]!==undefined ? code(match[1]) : formula(match[2]??match[3],!!match[3]);
    last=match.index+match[0].length;
  }
  return html+plain(s.slice(last));
}
function richTexExport(value){
  return richText(value,texEsc,(s,d)=>d?`\\[${s}\\]`:`\\(${s}\\)`,s=>`\\texttt{${texEsc(s)}}`);
}
// Keep a group of independent equations readable without zooming or scrolling
// back to the start of a long line. Only split top-level formula separators.
function equationGroup(source,render=s=>tex(s,true)) {
  const parts=[];
  let start=0,depth=0;
  for(const match of source.matchAll(/\\begin\{[^}]+\}|\\end\{[^}]+\}|,?\s*\\qquad\s*/g)){
    if(match[0].startsWith('\\begin'))depth++;
    else if(match[0].startsWith('\\end'))depth--;
    else if(!depth){
      parts.push(source.slice(start,match.index));
      start=match.index+match[0].length;
    }
  }
  parts.push(source.slice(start));
  return parts.map(x=>render(x.trim())).join('\n');
}


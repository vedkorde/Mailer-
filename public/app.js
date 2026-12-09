const $=id=>document.getElementById(id);
const EMAIL_RE=/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const VAR_RE=/\{\{\s*([^}|]+?)\s*(?:\|([^}]*))?\}\}/g;
const store=(k,v)=>{try{localStorage.setItem('m_'+k,v)}catch{}};
const load=k=>{try{return localStorage.getItem('m_'+k)}catch{return null}};
let csv=[],csvBad=0,mode='plain',htmlView=load('html_view')==='code'?'code':'visual',pvDevice=load('pv_device')==='mobile'?'mobile':'desktop',stop=false,verified=false,results=[],activeField=null,lastVarSig='',savedRange=null;
let inlineImages=(()=>{try{const v=JSON.parse(load('inline_imgs')||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch{return{}}})();
let emailBg=(()=>{try{const v=JSON.parse(load('bg')||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch{return{}}})();
let imgSeq=Object.keys(inlineImages).reduce((m,k)=>Math.max(m,Number(k.replace(/\D+/g,''))||0),0);
let attachments=[];
const saveInlineImages=()=>{try{localStorage.setItem('m_inline_imgs',JSON.stringify(inlineImages))}catch{}};
const saveBg=()=>store('bg',JSON.stringify(emailBg));
let customVars=(()=>{try{const v=JSON.parse(load('vars')||'[]');return Array.isArray(v)?v.filter(x=>x&&typeof x==='object'):[]}catch{return[]}})();
let varDefaults=(()=>{try{const v=JSON.parse(load('var_defaults')||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch{return{}}})();
const saveVars=()=>store('vars',JSON.stringify(customVars));
const saveVarDefaults=()=>store('var_defaults',JSON.stringify(varDefaults));
function toast(t,err){const d=document.createElement('div');d.className='toast'+(err?' err':'');d.textContent=t;$('toasts').append(d);setTimeout(()=>d.remove(),3800);}
async function post(u,d){const r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});return r.json();}
const smtp=()=>({host:$('host').value.trim(),port:$('port').value,user:$('user').value.trim(),pass:$('pass').value});

// persisted non-secret fields + draft
['host','port','user','fromName','from','replyTo','delay','testTo','subject','body','footer','recipients-text'].forEach(k=>{
  const v=load(k);if(v!==null)$(k).value=v;$(k).addEventListener('input',()=>store(k,$(k).value));});
if(load('mode')==='html')setMode('html');

$('preset').onchange=e=>{const[h,p]=e.target.value.split('|');if(h){$('host').value=h;$('port').value=p;store('host',h);store('port',p);}};
$('user').addEventListener('blur',()=>{const u=$('user').value.trim();if(!$('from').value&&EMAIL_RE.test(u)){$('from').value=u;store('from',u);}});
['host','port','user','pass'].forEach(k=>$(k).addEventListener('input',()=>{verified=false;$('verifyMsg').hidden=true;status();}));
$('eye').onclick=()=>{const s=$('pass').type==='password';$('pass').type=s?'text':'password';$('eye').textContent=s?'Hide':'Show';};

$('verifyBtn').onclick=async()=>{
  const m=$('verifyMsg');m.hidden=false;m.className='pill wait';m.textContent='Connecting…';
  const r=await post('/api/verify',{smtp:smtp()}).catch(e=>({ok:false,error:e.message}));
  verified=r.ok;m.className='pill '+(r.ok?'ok':'err');m.textContent=r.ok?'Connected. Credentials accepted.':'Failed: '+r.error;status();
};

// recipients
function parseCSV(t){const out=[];let row=[],c='',q=false;t=t.replace(/^\uFEFF/,'');
  for(let i=0;i<t.length;i++){const ch=t[i];
    if(q){if(ch=='"'&&t[i+1]=='"'){c+='"';i++}else if(ch=='"')q=false;else c+=ch}
    else if(ch=='"')q=true;else if(ch==','||ch==';'){row.push(c);c=''}
    else if(ch=='\n'||ch=='\r'){if(ch=='\r'&&t[i+1]=='\n')i++;row.push(c);c='';if(row.some(x=>x.trim()))out.push(row);row=[]}else c+=ch}
  row.push(c);if(row.some(x=>x.trim()))out.push(row);return out;}
async function importCSV(f){
  if(!f)return;const d=parseCSV(await f.text());if(!d.length)return;
  const head=d[0].map(h=>h.trim());const ei=head.findIndex(h=>h.toLowerCase().replace(/[\s_-]/g,'')==='email');
  if(ei<0){toast('CSV needs a header column named "email".',true);return;}
  csvBad=0;csv=d.slice(1).map(r=>{const o={};head.forEach((h,i)=>{if(h)o[h]=(r[i]||'').trim()});o.email=o[head[ei]];return o}).filter(r=>EMAIL_RE.test(r.email)||(csvBad++,false));
  refresh();toast('Imported '+csv.length+' recipients from '+f.name);}
$('csv').onchange=e=>importCSV(e.target.files[0]);
const dz=$('drop');['dragover','dragenter'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add('over')}));
['dragleave','drop'].forEach(ev=>dz.addEventListener(ev,()=>dz.classList.remove('over')));
dz.addEventListener('drop',e=>{e.preventDefault();importCSV(e.dataTransfer.files[0])});
$('clearBtn').onclick=()=>{csv=[];csvBad=0;$('recipients-text').value='';store('recipients-text','');$('csv').value='';refresh();};
function parseTextRecipients(raw){
  const trimmed=raw.trim();
  if(!trimmed)return{rows:[],bad:0};
  const firstLine=trimmed.split(/\r?\n/).find(l=>l.trim())||'';
  if(/[,;]/.test(firstLine)){
    const parsed=parseCSV(trimmed);
    if(parsed.length){
      const head=parsed[0].map(h=>h.trim());
      const ei=head.findIndex(h=>h.toLowerCase().replace(/[\s_-]/g,'')==='email');
      if(ei>=0&&!EMAIL_RE.test(head[ei])){
        let bad=0;
        const rows=parsed.slice(1).map(r=>{const o={};head.forEach((h,i)=>{if(h)o[h]=(r[i]||'').trim()});o.email=o[head[ei]]||'';return o}).filter(r=>EMAIL_RE.test(r.email)||(bad++,false));
        return{rows,bad};
      }
    }
  }
  let bad=0;const rows=[];
  trimmed.split(/[\s,;]+/).filter(Boolean).forEach(e=>{if(!EMAIL_RE.test(e))bad++;else rows.push({email:e})});
  return{rows,bad};
}
function collect(){
  const map=new Map();let dup=0,bad=csvBad;
  csv.forEach(r=>{const k=r.email.toLowerCase();if(map.has(k))dup++;else map.set(k,r)});
  const pasted=parseTextRecipients($('recipients-text').value);bad+=pasted.bad;
  pasted.rows.forEach(r=>{const k=r.email.toLowerCase();if(map.has(k))dup++;else map.set(k,r)});
  return{list:[...map.values()],dup,bad};}
function detectVars(){
  const vars=[],fallbacks={},seen=new Set(['email']);
  [$('subject').value,$('body').value,$('footer').value,emailBg.imageUrl||''].forEach(txt=>{
    VAR_RE.lastIndex=0;
    let m;
    while((m=VAR_RE.exec(txt))!==null){
      const rawKey=m[1].trim(),lk=rawKey.toLowerCase();
      if(rawKey&&!seen.has(lk)){seen.add(lk);vars.push(rawKey);}
      if(m[2]!==undefined&&!(lk in fallbacks))fallbacks[lk]=m[2];
    }
  });
  return{vars,fallbacks};
}
function csvCell(v){
  const s=String(v??'');
  return /[",\r\n;]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
}
function sampleVal(v){
  const l=v.toLowerCase();
  if(l==='name'||l==='first_name'||l==='firstname')return'Ana';
  if(l==='company'||l==='org'||l==='organization')return'Acme';
  return'sample_'+v.replace(/\s+/g,'_');
}
function getCsvColumns(list){
  const cols=new Set();
  list.forEach(r=>Object.keys(r).forEach(k=>cols.add(k.toLowerCase())));
  return cols;
}
function renderCsvGuide(list,detected){
  const rows=list||collect().list;
  const det=detected||detectVars();
  const cols=['email',...det.vars];
  const uploadedCols=getCsvColumns(rows);
  const hasRows=rows.length>0;
  $('csvGuideSub').textContent=det.vars.length
    ?'Create your CSV with these columns in sequence (1 = email, then your '+det.vars.length+' detected variable'+(det.vars.length>1?'s':'')+'):'
    :'No dynamic variables detected yet. Type {{name}} or any {{variable}} in Plain text or HTML to see required CSV columns.';
  const seq=$('colSeq');seq.innerHTML='';
  cols.forEach((c,i)=>{
    const li=document.createElement('li');
    li.textContent=c;
    if(i===0){li.className='req';li.title='Required email column';}
    else if(hasRows){li.className=uploadedCols.has(c.toLowerCase())?'ok':'miss';}
    seq.append(li);
  });
  const sampleRow=['ana@example.com',...det.vars.map(v=>{
    const lk=v.toLowerCase();
    const cv=customVars.find(x=>(x.key||'').trim().toLowerCase()===lk);
    return varDefaults[lk]||(cv&&cv.value)||det.fallbacks[lk]||sampleVal(v);
  })];
  $('csvSample').textContent=cols.map(csvCell).join(',')+'\n'+sampleRow.map(csvCell).join(',');
  const hint=$('csvMatchHint');
  if(!hasRows||!det.vars.length){hint.hidden=true;}
  else{
    const missing=det.vars.filter(v=>!uploadedCols.has(v.toLowerCase()));
    hint.hidden=false;
    hint.textContent=missing.length
      ?'Missing column(s) in uploaded CSV: '+missing.join(', ')+' (will fall back to the input value or {{...|fallback}}).'
      :'All '+det.vars.length+' detected variable column(s) matched in your uploaded CSV.';
  }
}
function allKeys(list,detected){
  const keys=['email'],seen=new Set(['email']);
  const add=k=>{const l=(k||'').trim().toLowerCase();if(l&&!seen.has(l)){seen.add(l);keys.push(k.trim());}};
  (detected||detectVars()).vars.forEach(add);
  list.forEach(r=>Object.keys(r).forEach(add));
  customVars.forEach(v=>add(v.key));
  return keys;
}
function renderChips(list,detected){
  const keys=allKeys(list||collect().list,detected);
  $('fields').innerHTML='';
  keys.forEach(k=>{const b=document.createElement('button');b.type='button';b.textContent='{{'+k+'}}';b.onclick=()=>ins('{{'+k+'}}');$('fields').append(b)});
}
function syncVarsUI(force){
  const rows=collect().list;
  const det=detectVars();
  const csvCols=getCsvColumns(rows);
  const hasRows=rows.length>0;
  const detSet=new Set(det.vars.map(k=>k.toLowerCase()));
  const sig=det.vars.map(k=>k.toLowerCase()).join('\0')+'|'+(hasRows?'1':'0')+'|'+[...csvCols].sort().join('\0')+'|'+customVars.filter(v=>!detSet.has((v.key||'').trim().toLowerCase())).length;
  renderChips(rows,det);
  renderCsvGuide(rows,det);
  if(!force&&sig===lastVarSig)return;
  lastVarSig=sig;
  const box=$('varsList');box.innerHTML='';
  det.vars.forEach(k=>{
    const lk=k.toLowerCase();
    const cv=customVars.find(x=>(x.key||'').trim().toLowerCase()===lk);
    if(!(lk in varDefaults)&&cv&&cv.value){varDefaults[lk]=cv.value;saveVarDefaults();}
    const row=document.createElement('div');row.className='var-row';
    const tag=document.createElement('div');tag.className='var-tag';
    const nameSpan=document.createElement('span');nameSpan.textContent='{{'+k+'}}';
    const badge=document.createElement('span');
    if(hasRows&&csvCols.has(lk)){badge.className='var-badge ok';badge.textContent='In CSV';}
    else if(hasRows){badge.className='var-badge warn';badge.textContent='Missing in CSV';}
    else{badge.className='var-badge';badge.textContent='Detected';}
    tag.append(nameSpan,badge);
    const vi=document.createElement('input');
    vi.placeholder=det.fallbacks[lk]?'Fallback: '+det.fallbacks[lk]:'Default / test value (CSV overrides)';
    vi.value=varDefaults[lk]??'';
    const clr=document.createElement('button');clr.type='button';clr.className='ghost';clr.textContent='Clear';
    vi.addEventListener('input',()=>{
      varDefaults[lk]=vi.value;saveVarDefaults();
      if(cv){cv.value=vi.value;saveVars();}
      renderCsvGuide();preview();
    });
    clr.onclick=()=>{
      vi.value='';delete varDefaults[lk];saveVarDefaults();
      if(cv){cv.value='';saveVars();}
      renderCsvGuide();preview();
    };
    row.append(tag,vi,clr);box.append(row);
  });
  customVars.forEach((v,idx)=>{
    const lk=(v.key||'').trim().toLowerCase();
    if(lk&&detSet.has(lk))return;
    const row=document.createElement('div');row.className='var-row';
    const ki=document.createElement('input');ki.className='var-k';ki.placeholder='variable_name';ki.value=v.key||'';
    const vi=document.createElement('input');vi.placeholder='value (optional default)';vi.value=v.value||'';
    const rm=document.createElement('button');rm.type='button';rm.className='ghost';rm.textContent='Remove';rm.setAttribute('aria-label','Remove variable');
    ki.addEventListener('input',()=>{
      customVars[idx].key=ki.value.replace(/[{}|]/g,'').trim();saveVars();
      renderChips();renderCsvGuide();preview();
    });
    vi.addEventListener('input',()=>{
      customVars[idx].value=vi.value;saveVars();
      const k2=(customVars[idx].key||'').trim().toLowerCase();
      if(k2){varDefaults[k2]=vi.value;saveVarDefaults();}
      renderCsvGuide();preview();
    });
    rm.onclick=()=>{customVars.splice(idx,1);saveVars();syncVarsUI(true);preview();};
    row.append(ki,vi,rm);box.append(row);
  });
}
$('addVarBtn').onclick=()=>{customVars.push({key:'',value:''});saveVars();syncVarsUI(true);const inputs=$('varsList').querySelectorAll('.var-k');if(inputs.length)inputs[inputs.length-1].focus();};
$('copyColsBtn').onclick=async()=>{
  const hdr=['email',...detectVars().vars].map(csvCell).join(',');
  try{await navigator.clipboard.writeText(hdr);toast('Copied CSV headers: '+hdr);}
  catch{toast('Headers: '+hdr);}
};
$('dlTplBtn').onclick=()=>{
  const det=detectVars(),cols=['email',...det.vars];
  const sample=['ana@example.com',...det.vars.map(v=>{
    const lk=v.toLowerCase();return varDefaults[lk]||det.fallbacks[lk]||sampleVal(v);
  })];
  const csvText=cols.map(csvCell).join(',')+'\n'+sample.map(csvCell).join(',')+'\n';
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csvText],{type:'text/csv'}));a.download='recipients-template.csv';a.click();
};
function refresh(){
  const{list,dup,bad}=collect();
  $('s-valid').textContent=list.length;$('s-dup').textContent=dup;$('s-bad').textContent=bad;
  const cols=['email'];list.forEach(r=>Object.keys(r).forEach(k=>{if(!cols.includes(k))cols.push(k)}));
  const t=$('rtable');t.innerHTML='';$('tw').hidden=!list.length;
  if(list.length){const h=t.createTHead().insertRow();cols.forEach(c=>{const th=document.createElement('th');th.textContent=c;h.append(th)});
    const tb=t.createTBody();list.slice(0,50).forEach(r=>{const tr=tb.insertRow();cols.forEach(c=>tr.insertCell().textContent=r[c]||'')});
    if(list.length>50){const tr=tb.insertRow();const td=tr.insertCell();td.colSpan=cols.length;td.textContent='+ '+(list.length-50)+' more';}}
  syncVarsUI();
  const w=$('pvWho'),cur=w.value;w.innerHTML='';(list.length?list.slice(0,50):[{email:'sample@example.com'}]).forEach((r,i)=>{const o=document.createElement('option');o.value=i;o.textContent=r.email;w.append(o)});if(cur&&w.options[cur])w.value=cur;
  preview();status();}
['subject','body','footer','visualBody'].forEach(id=>$(id).addEventListener('focus',()=>{activeField=$(id);}));
function saveVisualSelection(){
  const sel=window.getSelection();
  if(sel&&sel.rangeCount&&$('visualBody').contains(sel.anchorNode))savedRange=sel.getRangeAt(0).cloneRange();
}
['keyup','mouseup','input','blur'].forEach(ev=>$('visualBody').addEventListener(ev,saveVisualSelection));
function insertHtmlInVisual(htmlStr){
  const ed=$('visualBody');ed.focus();
  const sel=window.getSelection();
  if(savedRange&&ed.contains(savedRange.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(savedRange);}
  if(sel&&sel.rangeCount&&ed.contains(sel.anchorNode)){
    const range=sel.getRangeAt(0);range.deleteContents();
    const frag=range.createContextualFragment(htmlStr);
    const last=frag.lastChild;range.insertNode(frag);
    if(last){range.setStartAfter(last);range.collapse(true);sel.removeAllRanges();sel.addRange(range);savedRange=range.cloneRange();}
  }else{ed.insertAdjacentHTML('beforeend',htmlStr);}
  syncFromVisual();
}
function insertTextInField(el,t){
  const s=el.selectionStart??el.value.length,e=el.selectionEnd??el.value.length;
  el.value=el.value.slice(0,s)+t+el.value.slice(e);el.focus();el.selectionStart=el.selectionEnd=s+t.length;
  store(el.id,el.value);syncVarsUI();preview();status();
}
function ins(t){
  if(activeField===$('visualBody')||(mode==='html'&&htmlView==='visual'&&activeField!==$('subject')&&activeField!==$('footer'))){
    insertHtmlInVisual(esc(t));return;
  }
  insertTextInField(activeField||$('body'),t);
}
$('recipients-text').addEventListener('input',refresh);

// message
const TEMPLATES={
  blank:'',
  announcement:'<div style="max-width:600px;margin:0 auto;font-family:Arial,Helvetica,sans-serif;color:#1e293b"><h1 style="font-size:24px;margin:0 0 12px;color:#111827">Big news for {{company|your team}}</h1><p style="margin:0 0 14px">Hi {{name|there}},</p><p style="margin:0 0 18px">We just launched something new and wanted you to be the first to see it. Use the Image button above to drop a banner right here.</p><p style="margin:20px 0"><a href="https://example.com" style="display:inline-block;padding:12px 24px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;border-radius:8px">See what\'s new</a></p><p style="margin:18px 0 0;color:#475569">Best,<br>Your Team</p></div>',
  promo:'<div style="max-width:600px;margin:0 auto;font-family:Arial,Helvetica,sans-serif;color:#1e293b"><p style="display:inline-block;padding:4px 10px;border-radius:99px;background:#eef2ff;color:#4f46e5;font-size:12px;font-weight:700;margin:0 0 12px">SPECIAL OFFER</p><h1 style="font-size:24px;margin:0 0 12px">Hi {{name|there}}, save {{discount|20%}} today</h1><p style="margin:0 0 12px">Here is what is included:</p><ul style="margin:0 0 18px;padding-left:20px"><li>Fast setup for {{company|your workspace}}</li><li>Full access to every feature</li><li>Priority support whenever you need it</li></ul><p style="margin:20px 0"><a href="https://example.com" style="display:inline-block;padding:12px 24px;background:#0ea5e9;color:#ffffff;text-decoration:none;font-weight:700;border-radius:8px">Claim {{discount|20%}} off</a></p></div>',
  followup:'<div style="max-width:600px;font-family:Arial,Helvetica,sans-serif;color:#1e293b"><p style="margin:0 0 12px">Hi {{name|there}},</p><p style="margin:0 0 12px">Wanted to follow up on my previous note about <b>{{company|your project}}</b>. Would love to hear your thoughts if you have a minute this week.</p><p style="margin:0">Best regards,</p></div>'
};
function htmlToVisual(html){
  const safe=String(html||'').replace(/<script[\s\S]*?<\/script>/gi,'');
  return safe.replace(/src=(["'])cid:([^"']+)\1/gi,(m,q,cid)=>{
    const img=inlineImages[cid];
    return img?`src=${q}${img.dataUrl}${q} data-cid=${q}${cid}${q}`:m;
  });
}
function visualToHtml(){
  const clone=$('visualBody').cloneNode(true);
  clone.querySelectorAll('script').forEach(s=>s.remove());
  clone.querySelectorAll('img[data-cid]').forEach(img=>{
    const cid=img.getAttribute('data-cid');
    if(cid)img.setAttribute('src','cid:'+cid);
  });
  return clone.innerHTML;
}
function syncFromVisual(){
  $('body').value=visualToHtml();
  store('body',$('body').value);
  syncVarsUI();preview();status();
}
$('visualBody').addEventListener('input',syncFromVisual);
function setHtmlView(v){
  htmlView=v;store('html_view',v);
  document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('on',x.dataset.view===v));
  if(mode!=='html'){$('visualBody').hidden=true;$('body').hidden=false;return;}
  if(v==='visual'){
    $('visualBody').innerHTML=htmlToVisual($('body').value);
    $('visualBody').hidden=false;$('body').hidden=true;
  }else{
    $('visualBody').hidden=true;$('body').hidden=false;
  }
}
function setMode(m){
  mode=m;store('mode',m);
  document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('on',x.dataset.mode===m));
  const isHtml=m==='html';
  $('viewSeg').hidden=!isHtml;$('tplSelect').hidden=!isHtml;$('fmt').hidden=!isHtml;
  if(!isHtml){closeTools();$('visualBody').hidden=true;$('body').hidden=false;}
  else setHtmlView(htmlView);
}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{setMode(b.dataset.mode);preview();status();});
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{setHtmlView(b.dataset.view);});
$('tplSelect').onchange=()=>{
  const key=$('tplSelect').value;if(!key)return;
  if($('body').value.trim()&&!confirm('Replace current message with this template?')){$('tplSelect').value='';return;}
  $('body').value=TEMPLATES[key]||'';store('body',$('body').value);
  if(htmlView==='visual')$('visualBody').innerHTML=htmlToVisual($('body').value);
  $('tplSelect').value='';syncVarsUI();preview();status();
};
function wrapCodeSnippet(before,after,fallback){
  const a=$('body'),s=a.selectionStart,e=a.selectionEnd,sel=a.value.slice(s,e)||fallback||'';
  a.value=a.value.slice(0,s)+before+sel+after+a.value.slice(e);
  a.focus();a.selectionStart=s+before.length;a.selectionEnd=s+before.length+sel.length;
  store('body',a.value);syncVarsUI();preview();status();
}
function insertCodeSnippet(snippet){
  const a=$('body'),s=a.selectionStart??a.value.length,e=a.selectionEnd??a.value.length;
  a.value=a.value.slice(0,s)+snippet+a.value.slice(e);
  a.focus();a.selectionStart=a.selectionEnd=s+snippet.length;
  store('body',a.value);syncVarsUI();preview();status();
}
function insertCustomHtml(snippet){
  if(mode==='html'&&htmlView==='visual')insertHtmlInVisual(snippet);
  else insertCodeSnippet(snippet);
}
document.querySelectorAll('.fmt button[data-cmd], .fmt button[data-ins]').forEach(b=>b.onclick=()=>{
  if(mode!=='html')return;
  if(htmlView==='visual'&&b.dataset.cmd){
    const ed=$('visualBody');ed.focus();
    const sel=window.getSelection();
    if(savedRange&&ed.contains(savedRange.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(savedRange);}
    document.execCommand(b.dataset.cmd,false,b.dataset.val||null);
    saveVisualSelection();syncFromVisual();return;
  }
  if(b.dataset.val==='H1')wrapCodeSnippet('<h1>','</h1>','Heading');
  else if(b.dataset.val==='H2')wrapCodeSnippet('<h2>','</h2>','Subheading');
  else if(b.dataset.val==='P')wrapCodeSnippet('<p>','</p>','Paragraph');
  else if(b.dataset.ins==='b')wrapCodeSnippet('<b>','</b>','bold text');
  else if(b.dataset.ins==='i')wrapCodeSnippet('<i>','</i>','italic text');
  else if(b.dataset.ins==='u')wrapCodeSnippet('<u>','</u>','underlined text');
  else if(b.dataset.ins==='s')wrapCodeSnippet('<s>','</s>','strikethrough');
  else if(b.dataset.ins==='left')wrapCodeSnippet('<div style="text-align:left">','</div>','Left aligned text');
  else if(b.dataset.ins==='center')wrapCodeSnippet('<div style="text-align:center">','</div>','Centered text');
  else if(b.dataset.ins==='right')wrapCodeSnippet('<div style="text-align:right">','</div>','Right aligned text');
  else if(b.dataset.ins==='ul')wrapCodeSnippet('<ul>\n  <li>','</li>\n</ul>','List item');
  else if(b.dataset.ins==='ol')wrapCodeSnippet('<ol>\n  <li>','</li>\n</ol>','List item');
  else if(b.dataset.ins==='hr')insertCodeSnippet('<hr style="border:0;border-top:1px solid #e2e8f0;margin:18px 0">');
});
$('textColor').addEventListener('input',()=>{
  if(mode!=='html')return;
  const c=$('textColor').value;
  if(htmlView==='visual'){
    const ed=$('visualBody');ed.focus();
    const sel=window.getSelection();
    if(savedRange&&ed.contains(savedRange.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(savedRange);}
    document.execCommand('foreColor',false,c);saveVisualSelection();syncFromVisual();
  }else{
    wrapCodeSnippet(`<span style="color:${c}">`,'</span>','colored text');
  }
});
function closeTools(){
  $('insertBar').hidden=true;
  ['tool-image','tool-link','tool-button','tool-bg'].forEach(id=>$(id).hidden=true);
}
document.querySelectorAll('.close-tool').forEach(b=>b.onclick=closeTools);
document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{
  const t=b.dataset.tool,target=$('tool-'+t),wasOpen=!$('insertBar').hidden&&!target.hidden;
  closeTools();
  if(wasOpen)return;
  $('insertBar').hidden=false;target.hidden=false;
  if(t==='link'){
    const selText=htmlView==='visual'?(window.getSelection()?.toString()||''):$('body').value.slice($('body').selectionStart,$('body').selectionEnd);
    if(selText)$('linkText').value=selText;
    $('linkUrl').focus();
  }else if(t==='image')$('imgUrl').focus();
  else if(t==='button')$('ctaText').focus();
  else if(t==='bg')syncBgUI();
});
function hasBg(){
  return !!(emailBg.color||emailBg.cardColor||emailBg.imageCid||emailBg.imageUrl);
}
function applyVisualBg(){
  const ed=$('visualBody');
  const bgUrl=emailBg.imageCid&&inlineImages[emailBg.imageCid]?inlineImages[emailBg.imageCid].dataUrl:(emailBg.imageUrl||'');
  ed.style.backgroundColor=emailBg.cardColor||emailBg.color||'#ffffff';
  if(bgUrl&&!/\{\{/.test(bgUrl)&&!emailBg.cardColor){
    ed.style.backgroundImage=`url("${bgUrl.replace(/"/g,'\\"')}")`;
    ed.style.backgroundSize='cover';ed.style.backgroundPosition='center';ed.style.backgroundRepeat='no-repeat';
  }else{
    ed.style.backgroundImage='';ed.style.backgroundSize='';ed.style.backgroundPosition='';ed.style.backgroundRepeat='';
  }
}
function syncBgUI(){
  $('useBgColor').checked=!!emailBg.color;
  if(emailBg.color)$('bgColor').value=emailBg.color;
  $('useCardColor').checked=!!emailBg.cardColor;
  if(emailBg.cardColor)$('cardBgColor').value=emailBg.cardColor;
  $('bgImgUrl').value=emailBg.imageUrl||'';
  const st=$('bgImgStatus');
  if(emailBg.imageCid&&inlineImages[emailBg.imageCid]){
    st.hidden=false;st.className='pill ok';st.textContent='Uploaded: '+inlineImages[emailBg.imageCid].filename;
  }else{st.hidden=true;}
  applyVisualBg();
}
function updateBg(){
  emailBg.color=$('useBgColor').checked?$('bgColor').value:'';
  emailBg.cardColor=$('useCardColor').checked?$('cardBgColor').value:'';
  saveBg();applyVisualBg();syncVarsUI();preview();
}
$('useBgColor').onchange=updateBg;
$('bgColor').oninput=()=>{$('useBgColor').checked=true;updateBg();};
$('useCardColor').onchange=updateBg;
$('cardBgColor').oninput=()=>{$('useCardColor').checked=true;updateBg();};
document.querySelectorAll('.swatch').forEach(b=>b.onclick=()=>{
  emailBg.color=b.dataset.bg;emailBg.cardColor=b.dataset.card;
  saveBg();syncBgUI();preview();
});
$('uploadBgBtn').onclick=()=>$('bgFile').click();
$('bgFile').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  if(!f.type.startsWith('image/')){toast('Please select an image file.',true);return;}
  const dataUrl=await readFileDataUrl(f);
  const cid='img_'+(++imgSeq);
  inlineImages[cid]={cid,filename:f.name||cid+'.png',contentType:f.type||'image/png',dataUrl,contentBase64:String(dataUrl).split(',')[1]||''};
  saveInlineImages();
  emailBg.imageCid=cid;emailBg.imageUrl='';
  $('bgFile').value='';saveBg();syncBgUI();preview();
  toast('Background image set: '+f.name);
};
$('bgImgUrl').addEventListener('input',()=>{
  emailBg.imageUrl=$('bgImgUrl').value.trim();
  if(emailBg.imageUrl)emailBg.imageCid='';
  saveBg();syncBgUI();syncVarsUI();preview();
});
$('clearBgBtn').onclick=()=>{
  emailBg={};saveBg();syncBgUI();syncVarsUI();preview();
  toast('Background cleared.');
};
function readFileDataUrl(file){
  return new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=rej;fr.readAsDataURL(file);});
}
async function embedImageFile(file,alt,width){
  if(!file||!file.type.startsWith('image/')){toast('Please select an image file.',true);return;}
  const dataUrl=await readFileDataUrl(file);
  const cid='img_'+(++imgSeq);
  inlineImages[cid]={cid,filename:file.name||cid+'.png',contentType:file.type||'image/png',dataUrl,contentBase64:String(dataUrl).split(',')[1]||''};
  saveInlineImages();
  const w=width||'100%';
  const tag=`<img src="cid:${cid}" data-cid="${cid}" alt="${esc(alt||file.name||'Image')}" style="max-width:100%;width:${esc(w)};height:auto;border-radius:8px;display:block;margin:12px 0">`;
  insertCustomHtml(tag);
  toast('Image embedded: '+file.name);
}
$('uploadImgBtn').onclick=()=>$('imgFile').click();
$('imgFile').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  await embedImageFile(f,$('imgAlt').value.trim(),$('imgWidth').value);
  $('imgFile').value='';$('imgAlt').value='';closeTools();
};
$('insertImgBtn').onclick=()=>{
  const url=$('imgUrl').value.trim();if(!url){toast('Enter an image URL or upload an image file.',true);return;}
  const alt=$('imgAlt').value.trim(),w=$('imgWidth').value||'100%';
  insertCustomHtml(`<img src="${esc(url)}" alt="${esc(alt)}" style="max-width:100%;width:${esc(w)};height:auto;border-radius:8px;display:block;margin:12px 0">`);
  $('imgUrl').value='';$('imgAlt').value='';closeTools();
};
$('insertLinkBtn').onclick=()=>{
  const url=$('linkUrl').value.trim(),txt=$('linkText').value.trim()||url;
  if(!url){toast('Enter a URL.',true);return;}
  insertCustomHtml(`<a href="${esc(url)}" style="color:#4f46e5">${esc(txt)}</a>`);
  $('linkText').value='';$('linkUrl').value='';closeTools();
};
$('insertCtaBtn').onclick=()=>{
  const label=$('ctaText').value.trim()||'Click here',url=$('ctaUrl').value.trim()||'https://',color=$('ctaColor').value||'#4f46e5';
  insertCustomHtml(`<p style="margin:18px 0"><a href="${esc(url)}" style="display:inline-block;padding:12px 24px;background:${esc(color)};color:#ffffff;text-decoration:none;font-weight:700;border-radius:8px">${esc(label)}</a></p>`);
  $('ctaText').value='';$('ctaUrl').value='';closeTools();
};
$('visualBody').addEventListener('paste',async e=>{
  const items=[...(e.clipboardData?.items||[])];
  const imgItem=items.find(i=>i.type&&i.type.startsWith('image/'));
  if(imgItem){e.preventDefault();const f=imgItem.getAsFile();if(f)await embedImageFile(f,'Pasted image','100%');}
});
$('visualBody').addEventListener('dragover',e=>{if([...(e.dataTransfer?.types||[])].includes('Files'))e.preventDefault();});
$('visualBody').addEventListener('drop',async e=>{
  const files=[...(e.dataTransfer?.files||[])].filter(f=>f.type.startsWith('image/'));
  if(files.length){e.preventDefault();for(const f of files)await embedImageFile(f,f.name,'100%');}
});
function formatBytes(n){return n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';}
function renderAttachments(){
  const ul=$('attachList');ul.innerHTML='';
  attachments.forEach((a,idx)=>{
    const li=document.createElement('li');
    const nm=document.createElement('span');nm.textContent=a.filename;
    const sz=document.createElement('small');sz.textContent=formatBytes(a.size);
    const rm=document.createElement('button');rm.type='button';rm.className='ghost';rm.textContent='×';rm.setAttribute('aria-label','Remove attachment');
    rm.onclick=()=>{attachments.splice(idx,1);renderAttachments();};
    li.append(nm,sz,rm);ul.append(li);
  });
}
$('addAttachBtn').onclick=()=>$('attachFiles').click();
$('attachFiles').onchange=async e=>{
  for(const f of [...e.target.files]){
    const dataUrl=await readFileDataUrl(f);
    attachments.push({filename:f.name,contentType:f.type||'application/octet-stream',size:f.size,contentBase64:String(dataUrl).split(',')[1]||''});
  }
  $('attachFiles').value='';renderAttachments();
};
function buildAttachments(html){
  const out=[];
  Object.keys(inlineImages).forEach(cid=>{
    if(html&&html.includes('cid:'+cid)){
      const im=inlineImages[cid];
      out.push({filename:im.filename,contentType:im.contentType,contentBase64:im.contentBase64,cid:im.cid});
    }
  });
  attachments.forEach(a=>out.push({filename:a.filename,contentType:a.contentType,contentBase64:a.contentBase64}));
  return out;
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function mergeData(r){
  const data={};
  Object.keys(varDefaults).forEach(k=>{if(varDefaults[k]!==undefined&&varDefaults[k]!=='')data[k]=varDefaults[k];});
  customVars.forEach(v=>{const k=(v.key||'').trim();if(k&&v.value!==undefined&&v.value!=='')data[k]=v.value;});
  if(r)Object.keys(r).forEach(k=>{
    const val=r[k];
    const existing=Object.keys(data).find(x=>x.toLowerCase()===k.toLowerCase());
    if(val!==undefined&&val!==null&&val!==''){
      if(existing&&existing!==k)delete data[existing];
      data[k]=val;
    }else if(!existing){
      data[k]='';
    }
  });
  return data;
}
function merge(tpl,r,html){
  const data=mergeData(r);
  return tpl.replace(/\{\{\s*([^}|]+?)\s*(?:\|([^}]*))?\}\}/g,(m,k,fb)=>{
    const key=Object.keys(data).find(x=>x.toLowerCase()===k.toLowerCase());
    const v=(key&&data[key]!==''&&data[key]!==undefined)?data[key]:(fb||'');
    return html?esc(v):String(v);
  });
}
function htmlToText(html){
  const prepared=html
    .replace(/<style[\s\S]*?<\/style>/gi,'')
    .replace(/<script[\s\S]*?<\/script>/gi,'')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h[1-6])>/gi,'\n');
  const doc=new DOMParser().parseFromString(prepared,'text/html');
  return (doc.body.textContent||'').replace(/\u00a0/g,' ').replace(/\n{3,}/g,'\n\n').trim();
}
function wrapEmailBackground(innerHtml,r){
  if(!hasBg())return innerHtml;
  const rawImg=emailBg.imageCid?'cid:'+emailBg.imageCid:(emailBg.imageUrl?merge(emailBg.imageUrl,r,false).trim():'');
  const bgStyles=['width:100%'];
  if(emailBg.color)bgStyles.push('background-color:'+esc(emailBg.color));
  let tdAttr='';
  if(rawImg){
    const safeImg=esc(rawImg);
    bgStyles.push(`background-image:url('${safeImg}')`,'background-size:cover','background-position:center','background-repeat:no-repeat');
    tdAttr=` background="${safeImg}"`;
  }
  const cardStyles=['max-width:620px','margin:0 auto','text-align:left'];
  if(emailBg.cardColor)cardStyles.push('background-color:'+esc(emailBg.cardColor),'padding:14px 12px','border-radius:10px');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${bgStyles.join(';')}"><tr><td class="m-wrap" align="center"${tdAttr} style="padding:10px 6px"><div class="m-card" style="${cardStyles.join(';')}">${innerHtml}</div></td></tr></table>`;
}
function build(r){
  const subject=merge($('subject').value,r,false),foot=merge($('footer').value,r,false);
  const raw=$('body').value;let html,text;
  if(mode==='html'){html=merge(raw,r,true);text=htmlToText(html);
    if(foot)html+='<p style="color:#777;font-size:12px">'+esc(foot)+'</p>';
    html=wrapEmailBackground(html,r);}
  else{text=merge(raw,r,false);html='<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#222">'+esc(text).replace(/\n/g,'<br>')+(foot?'<br><br><span style="color:#777;font-size:12px">'+esc(foot)+'</span>':'')+'</div>';}
  if(foot)text+='\n\n'+foot;return{subject,html,text};}
function resolvePreviewCids(html){
  return String(html||'').replace(/cid:([a-zA-Z0-9_-]+)/g,(m,cid)=>{
    const img=inlineImages[cid];
    return img?img.dataUrl:m;
  });
}
function setPvDevice(d){
  pvDevice=d==='mobile'?'mobile':'desktop';store('pv_device',pvDevice);
  document.querySelectorAll('#pvDeviceSeg button').forEach(b=>b.classList.toggle('on',b.dataset.device===pvDevice));
  $('pvStage').classList.toggle('mobile',pvDevice==='mobile');
}
document.querySelectorAll('#pvDeviceSeg button').forEach(b=>b.onclick=()=>setPvDevice(b.dataset.device));
function renderPreviewNow(){
  if(mode==='html'&&htmlView==='visual')$('body').value=visualToHtml();
  const{list}=collect();const r=list[$('pvWho').value||0]||{email:'sample@example.com'};const m=build(r);
  const pad=(mode==='html'&&hasBg())?'0':'14px';
  $('pvSubj').textContent=m.subject||'(no subject)';
  $('pvFrame').srcdoc=`<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="font-family:Arial,sans-serif;margin:${pad};color:#222">${resolvePreviewCids(m.html)}</body></html>`;
}
let pt;function preview(){clearTimeout(pt);pt=setTimeout(renderPreviewNow,120);}
$('pvRefreshBtn').onclick=()=>{
  clearTimeout(pt);
  syncVarsUI();
  renderPreviewNow();
  const b=$('pvRefreshBtn');b.textContent='✓ Refreshed';
  setTimeout(()=>{b.textContent='↻ Refresh';},900);
};
['subject','body','footer'].forEach(k=>$(k).addEventListener('input',()=>{syncVarsUI();preview();status()}));$('pvWho').onchange=preview;

function hasBody(){
  const v=$('body').value;
  return !!(v.trim()&&($('body').value.replace(/<br\s*\/?>/gi,'').trim()||/<(img|hr)\b/i.test(v)));
}
function status(){
  const{list}=collect();
  $('n-account').classList.toggle('ok',verified);$('n-recipients').classList.toggle('ok',list.length>0);
  $('n-message').classList.toggle('ok',!!($('subject').value.trim()&&hasBody()));}

// sending
const base=()=>({from:$('from').value.trim(),fromName:$('fromName').value.trim(),replyTo:$('replyTo').value.trim()});
function check(){
  if(!$('host').value.trim()||!$('user').value.trim()||!$('pass').value||!$('from').value.trim()){toast('Fill in the SMTP host, username, password and sender email.',true);location.hash='account';return false}
  if(!EMAIL_RE.test($('from').value.trim())){toast('Sender email (From) must include a domain, e.g. you@yourdomain.com.',true);location.hash='account';$('from').focus();return false}
  const rt=$('replyTo').value.trim();
  if(rt&&!EMAIL_RE.test(rt)){toast('Reply-to must be a valid email address.',true);location.hash='account';$('replyTo').focus();return false}
  if(!$('subject').value.trim()||!hasBody()){toast('Add a subject and a message.',true);location.hash='message';return false}return true;}
function logLine(t,err){const li=document.createElement('li');if(err)li.className='err';li.textContent=t;$('log').prepend(li);}
$('testBtn').onclick=async()=>{
  if(!check())return;const to=$('testTo').value.trim();if(!EMAIL_RE.test(to)){toast('Enter a valid test address.',true);return}
  const r=collect().list[0]||{email:to};const m=build(r);const att=buildAttachments(m.html);$('testBtn').disabled=true;
  const res=await post('/api/send',{smtp:smtp(),message:{...base(),to,...m,subject:'[Test] '+m.subject,attachments:att}}).catch(e=>({ok:false,error:e.message}));
  $('testBtn').disabled=false;toast(res.ok?'Test sent to '+to:'Test failed: '+res.error,!res.ok);logLine((res.ok?'Test sent to ':'Test failed for ')+to+(res.ok?'':': '+res.error),!res.ok);};
async function run(list){
  stop=false;$('sendBtn').disabled=$('testBtn').disabled=true;$('stopBtn').hidden=false;$('prog').hidden=$('runStats').hidden=false;$('after').hidden=true;$('log').innerHTML='';
  results=[];let ok=0,fail=0;const delay=Math.max(0,Number($('delay').value)||0)*1000;
  for(let i=0;i<list.length;i++){
    if(stop)break;const r=list[i],m=build(r),att=buildAttachments(m.html);
    const res=await post('/api/send',{smtp:smtp(),message:{...base(),to:r.email,...m,attachments:att}}).catch(e=>({ok:false,error:e.message}));
    res.ok?ok++:fail++;results.push({r,ok:res.ok,msg:res.ok?'sent':res.error});logLine((res.ok?'Sent: ':'Failed: ')+r.email+(res.ok?'':' ('+res.error+')'),!res.ok);
    $('barFill').style.width=((i+1)/list.length*100)+'%';$('r-sent').textContent=ok;$('r-fail').textContent=fail;$('r-left').textContent=list.length-i-1;
    const left=list.length-i-1;$('eta').textContent=left&&delay?'About '+Math.ceil(left*(delay/1000+1)/60)+' min left':'';
    if(delay&&i<list.length-1)await new Promise(r=>setTimeout(r,delay));}
  $('eta').textContent=stop?'Stopped.':'Finished.';$('sendBtn').disabled=$('testBtn').disabled=false;$('stopBtn').hidden=true;$('after').hidden=false;$('retryBtn').hidden=!fail;
  toast(`${ok} sent, ${fail} failed`,fail>0&&!ok);}
$('sendBtn').onclick=()=>{if(!check())return;const{list}=collect();if(!list.length){toast('Add at least one valid recipient.',true);location.hash='recipients';return}
  if(confirm('Send this email to '+list.length+' recipient(s)?'))run(list);};
$('retryBtn').onclick=()=>{const f=results.filter(x=>!x.ok).map(x=>x.r);if(f.length&&confirm('Retry '+f.length+' failed recipient(s)?'))run(f);};
$('exportBtn').onclick=()=>{const q=s=>'"'+String(s).replace(/"/g,'""')+'"';
  const t='email,status,detail\n'+results.map(x=>[x.r.email,x.ok?'sent':'failed',x.msg].map(q).join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));a.download='send-log.csv';a.click();};
$('stopBtn').onclick=()=>{stop=true};
setPvDevice(pvDevice);
syncBgUI();
syncVarsUI(true);
refresh();

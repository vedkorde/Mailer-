const $=id=>document.getElementById(id);
let csv=[],csvBad=0,mode='plain',stop=false,verified=false,results=[];
const EMAIL_RE=/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const store=(k,v)=>{try{localStorage.setItem('m_'+k,v)}catch{}};
const load=k=>{try{return localStorage.getItem('m_'+k)}catch{return null}};
function toast(t,err){const d=document.createElement('div');d.className='toast'+(err?' err':'');d.textContent=t;$('toasts').append(d);setTimeout(()=>d.remove(),3800);}
async function post(u,d){const r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});return r.json();}
const smtp=()=>({host:$('host').value.trim(),port:$('port').value,user:$('user').value.trim(),pass:$('pass').value});

// persisted non-secret fields + draft
['host','port','user','fromName','from','replyTo','delay','testTo','subject','body','footer','recipients-text'].forEach(k=>{
  const v=load(k);if(v!==null)$(k).value=v;$(k).addEventListener('input',()=>store(k,$(k).value));});
if(load('mode')==='html')setMode('html');

$('preset').onchange=e=>{const[h,p]=e.target.value.split('|');if(h){$('host').value=h;$('port').value=p;store('host',h);store('port',p);}};
$('user').addEventListener('blur',()=>{if(!$('from').value){$('from').value=$('user').value;store('from',$('from').value);}});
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
function collect(){
  const map=new Map();let dup=0,bad=csvBad;
  csv.forEach(r=>{const k=r.email.toLowerCase();if(map.has(k))dup++;else map.set(k,r)});
  $('recipients-text').value.split(/[\s,;]+/).filter(Boolean).forEach(e=>{
    if(!EMAIL_RE.test(e)){bad++;return}const k=e.toLowerCase();if(map.has(k))dup++;else map.set(k,{email:e})});
  return{list:[...map.values()],dup,bad};}
function refresh(){
  const{list,dup,bad}=collect();
  $('s-valid').textContent=list.length;$('s-dup').textContent=dup;$('s-bad').textContent=bad;
  const keys=['email'];list.forEach(r=>Object.keys(r).forEach(k=>{if(!keys.includes(k))keys.push(k)}));
  const t=$('rtable');t.innerHTML='';$('tw').hidden=!list.length;
  if(list.length){const cols=keys.slice(0,4);const h=t.createTHead().insertRow();cols.forEach(c=>{const th=document.createElement('th');th.textContent=c;h.append(th)});
    const tb=t.createTBody();list.slice(0,50).forEach(r=>{const tr=tb.insertRow();cols.forEach(c=>tr.insertCell().textContent=r[c]||'')});
    if(list.length>50){const tr=tb.insertRow();const td=tr.insertCell();td.colSpan=cols.length;td.textContent='+ '+(list.length-50)+' more';}}
  $('fields').innerHTML='';keys.forEach(k=>{const b=document.createElement('button');b.textContent='{{'+k+'}}';b.onclick=()=>ins('{{'+k+'}}');$('fields').append(b)});
  const w=$('pvWho'),cur=w.value;w.innerHTML='';(list.length?list.slice(0,50):[{email:'sample@example.com',name:'Sample'}]).forEach((r,i)=>{const o=document.createElement('option');o.value=i;o.textContent=r.email;w.append(o)});if(cur&&w.options[cur])w.value=cur;
  preview();status();}
function ins(t){const b=$('body'),s=b.selectionStart;b.value=b.value.slice(0,s)+t+b.value.slice(b.selectionEnd);b.focus();b.selectionStart=b.selectionEnd=s+t.length;store('body',b.value);preview();}
$('recipients-text').addEventListener('input',refresh);

// message
function setMode(m){mode=m;store('mode',m);document.querySelectorAll('.seg button').forEach(x=>x.classList.toggle('on',x.dataset.mode===m));$('fmt').hidden=m!=='html';}
document.querySelectorAll('.seg button').forEach(b=>b.onclick=()=>{setMode(b.dataset.mode);preview()});
document.querySelectorAll('[data-ins]').forEach(b=>b.onclick=()=>{
  const a=$('body'),s=a.selectionStart,e=a.selectionEnd,sel=a.value.slice(s,e),k=b.dataset.ins;
  const r={b:`<b>${sel||'bold text'}</b>`,i:`<i>${sel||'italic text'}</i>`,a:`<a href="https://">${sel||'link text'}</a>`,br:'<br>'}[k];
  a.value=a.value.slice(0,s)+r+a.value.slice(e);a.focus();store('body',a.value);preview();});
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function merge(tpl,r,html){return tpl.replace(/\{\{\s*([^}|]+?)\s*(?:\|([^}]*))?\}\}/g,(m,k,fb)=>{const key=Object.keys(r).find(x=>x.toLowerCase()===k.toLowerCase());const v=(key&&r[key])||fb||'';return html?esc(v):v})}
function build(r){
  const subject=merge($('subject').value,r,false),foot=merge($('footer').value,r,false);
  const raw=$('body').value;let html,text;
  if(mode==='html'){html=merge(raw,r,true);text=html.replace(/<style[\s\S]*?<\/style>/gi,'').replace(/<br\s*\/?>|<\/p>|<\/div>/gi,'\n').replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').replace(/\n{3,}/g,'\n\n').trim();
    if(foot)html+='<p style="color:#777;font-size:12px">'+esc(foot)+'</p>';}
  else{text=merge(raw,r,false);html='<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#222">'+esc(text).replace(/\n/g,'<br>')+(foot?'<br><br><span style="color:#777;font-size:12px">'+esc(foot)+'</span>':'')+'</div>';}
  if(foot)text+='\n\n'+foot;return{subject,html,text};}
let pt;function preview(){clearTimeout(pt);pt=setTimeout(()=>{
  const{list}=collect();const r=list[$('pvWho').value||0]||{email:'sample@example.com',name:'Sample'};const m=build(r);
  $('pvSubj').textContent=m.subject||'(no subject)';$('pvFrame').srcdoc='<body style="font-family:Arial,sans-serif;margin:14px;color:#222">'+m.html;},120);}
['subject','body','footer'].forEach(k=>$(k).addEventListener('input',()=>{preview();status()}));$('pvWho').onchange=preview;

function status(){
  const{list}=collect();
  $('n-account').classList.toggle('ok',verified);$('n-recipients').classList.toggle('ok',list.length>0);
  $('n-message').classList.toggle('ok',!!($('subject').value.trim()&&$('body').value.trim()));}

// sending
const base=()=>({from:$('from').value.trim(),fromName:$('fromName').value.trim(),replyTo:$('replyTo').value.trim()});
function check(){
  if(!$('host').value||!$('user').value||!$('pass').value||!$('from').value){toast('Fill in the SMTP host, username, password and sender email.',true);location.hash='account';return false}
  if(!$('subject').value.trim()||!$('body').value.trim()){toast('Add a subject and a message.',true);location.hash='message';return false}return true;}
function logLine(t,err){const li=document.createElement('li');if(err)li.className='err';li.textContent=t;$('log').prepend(li);}
$('testBtn').onclick=async()=>{
  if(!check())return;const to=$('testTo').value.trim();if(!EMAIL_RE.test(to)){toast('Enter a valid test address.',true);return}
  const r=collect().list[0]||{email:to,name:'Test'};const m=build(r);$('testBtn').disabled=true;
  const res=await post('/api/send',{smtp:smtp(),message:{...base(),to,...m,subject:'[Test] '+m.subject}}).catch(e=>({ok:false,error:e.message}));
  $('testBtn').disabled=false;toast(res.ok?'Test sent to '+to:'Test failed: '+res.error,!res.ok);logLine((res.ok?'Test sent to ':'Test failed for ')+to+(res.ok?'':': '+res.error),!res.ok);};
async function run(list){
  stop=false;$('sendBtn').disabled=$('testBtn').disabled=true;$('stopBtn').hidden=false;$('prog').hidden=$('runStats').hidden=false;$('after').hidden=true;$('log').innerHTML='';
  results=[];let ok=0,fail=0;const delay=Math.max(0,Number($('delay').value)||0)*1000;
  for(let i=0;i<list.length;i++){
    if(stop)break;const r=list[i],m=build(r);
    const res=await post('/api/send',{smtp:smtp(),message:{...base(),to:r.email,...m}}).catch(e=>({ok:false,error:e.message}));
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
refresh();

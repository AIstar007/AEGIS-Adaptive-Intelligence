'use strict';
const $ = id => document.getElementById(id);
const stages=['Open','In progress','Waiting','Resolved'];
const priorities=['Urgent','High','Normal','Low'];
const colors=stages.map((_,i)=>'var(--stage'+(i+1)+')');
const backgrounds=['#edf3ff','#f3effe','#fff5df','#ddf6ee'];
const fmt=t=>new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
const day=t=>new Date(t).toLocaleDateString('en-CA');
const active=t=>t.stage!=='Resolved';
const late=t=>active(t)&&t.due<Date.now();
const owner=t=>t.owner||'Unassigned';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const form=$('ticketForm'), field=k=>form.elements.namedItem(k);
function options(node,values,placeholder){
 const selected=node.value;
 node.replaceChildren(...values.map(v=>new Option(v,v)));
 if(placeholder) node.prepend(new Option(placeholder,''));
 node.value=values.includes(selected)?selected:placeholder?'':values[0];
}
options(field('stage'),stages);
options(field('priority'),priorities);
options($('status'),['Active','Overdue','Due soon','On track',...stages],'All statuses');
options($('priority'),priorities,'All priorities');
let boardView=false, tickets=[],page='dashboard',editing=null,db;
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel(judging?'aegis-demo':'aegis-queue'):null;
function warn(message){$('alert').hidden=false;$('alert').textContent=message;}
let requestVersion=0, synced=false;
function load(){
 if(team.active){
  const version=++requestVersion;
  team.list().then(rows=>{
   if(version!==requestVersion)return;
   if(synced && rows.length===tickets.length && rows.every((t,i)=>t.id===tickets[i].id&&t.updated===tickets[i].updated&&t.events.length===tickets[i].events.length))return;
   tickets=rows;
   synced=true;
   document.dispatchEvent(new Event('queueLoaded'));
   $('alert').hidden=true;
   render();
  }).catch(()=>{
   if(version!==requestVersion)return;
   synced=false;
   tickets=[];
   render();
   warn('Team queue unavailable. Check your connection. Retrying in 30 seconds.');
  });
  return;
 }
 const q=db.transaction('tickets').objectStore('tickets').getAll();
 q.onsuccess=()=>{tickets=q.result;$('showCase').disabled=false;render()};
 q.onerror=()=>warn('Could not read local tickets.');
}
if(team.active){
 team.watch(load);
 load();
 setInterval(()=>{if(!document.hidden)load();},30000);
}else if(!team.locked)try {
 const req=indexedDB.open(judging?'aegis-judge':'aegis-operations',1);
 req.onupgradeneeded=()=>{const store=req.result.createObjectStore('tickets',{keyPath:'id',autoIncrement:true});if(judging)seedQueue(store);};
 req.onsuccess=()=>{db=req.result;load();if(channel)channel.onmessage=load;};
 req.onerror=()=>warn('Local ticket storage unavailable. Enable site storage.');
} catch { warn('Local ticket storage unavailable. Enable site storage.'); }
const number=id=>'RF-'+String(id).padStart(5,'0');
function edit(t=null,params=new URLSearchParams()){
 if(team.active&&!synced)return warn('Wait for the shared queue to load.');
 if(team.role==='viewer'&&!t)return warn('Viewers have read-only access.');
 const locked=team.role==='viewer'||(team.role==='agent'&&t?.stage==='Resolved');
 for(const control of form.querySelectorAll('input,select,textarea'))control.disabled=locked;
 field('stage').querySelector('[value="Resolved"]').disabled=team.role==='agent';
 $('save').hidden=locked;
 $('noteLabel').hidden=locked;
 $('analyze').hidden=!t;
 $('analyze').onclick=()=>assistant.open(t.id);
 $('customerChat').hidden=!(team.active&&t?.last_sender);
 $('customerChat').onclick=()=>conversation(t,team.conversation,team.role==='viewer',()=>{team.announce();load();});
 editing=t;
 form.reset();
 $('error').textContent='';
 $('dialogTitle').textContent=t?number(t.id):'New ticket';
 $('save').textContent=t?'Save changes':'Create ticket';
 const due=new Date(t?t.due:Date.now()+86400000);
 field('due').value=new Date(+due-due.getTimezoneOffset()*60000).toISOString().slice(0,16);
 field('priority').value='Normal';
 if(t){
  for(const k of ['subject','order','amount','owner','stage','priority'])field(k).value=t[k];
 }else{
  field('order').value=params.get('order')||'';
  field('amount').value=params.get('amount')||'';
  if(params.has('outcome'))field('subject').value='Refund review · '+params.get('outcome').slice(0,60);
 }
 $('reviewLink').hidden=!t||judging;
 const suggest=()=>{
  const panel=$('routing'),topic=assistant.classify(field('subject').value);
  panel.hidden=locked||!!field('owner').value||!field('subject').value.trim()||field('stage').value==='Resolved';
  if(panel.hidden)return;
  const loads=new Map();
  for(const item of tickets){
   if(!item.owner||item.id===t?.id)continue;
   const stats=loads.get(item.owner)||{count:0,experience:0};
   if(active(item))stats.count++;
   if(item.stage==='Resolved'&&assistant.classify(item.subject)===topic)stats.experience++;
   loads.set(item.owner,stats);
  }
  const score=stats=>stats.count-Math.min(2,stats.experience);
  const best=[...loads].sort((a,b)=>score(a[1])-score(b[1])||a[1].count-b[1].count||a[0].localeCompare(b[0]))[0];
  if(!best){panel.hidden=true;return;}
  const [alias,stats]=best;
  panel.textContent=topic+' · '+stats.count+' active · '+stats.experience+' similar resolved';
  const use=document.createElement('button');
  use.type='button';use.textContent='Assign to '+alias;
  use.onclick=()=>{field('owner').value=alias;panel.hidden=true;};
  panel.append(document.createElement('br'),use);
 };
 field('owner').oninput=field('stage').onchange=field('subject').onchange=suggest;
 suggest();
 if(t)$('reviewLink').href='/review.html#'+new URLSearchParams({order:t.order,amount:t.amount});
 timeline(t);
 $('deadline').innerHTML=t?slaTag(t):'';
 $('editor').showModal();
 $('editor').scrollTop=0;
}
$('reviewLink').onclick=e=>{
 if(editing && (field('note').value.trim()||['order','subject','amount','priority','stage','owner'].some(k=>field(k).value!==editing[k])) && !confirm('Open the saved order and discard unsaved changes?'))e.preventDefault();
};
$('create').onclick=()=>edit();
$('close').onclick=()=>$('editor').close();
form.onsubmit=async e=>{
 e.preventDefault();
 const error=m=>$('error').textContent=m;
 if(team.role==='viewer'||$('save').hidden||$('save').disabled)return;
 if(!db&&!team.active)return error('Storage unavailable. Ticket was not saved.');
 const data=Object.fromEntries(new FormData(form));
 const note=data.note.trim();
 delete data.note;
 data.owner=data.owner.trim();
 data.subject=data.subject.trim();
 data.due=+new Date(data.due);
 if(!Number.isFinite(data.due))return error('Enter a valid due date.');
 if(data.amount && Number(data.amount)<=0)return error('Enter a positive amount or leave blank.');
 const resolved=data.stage==='Resolved';
 const closing=resolved&&editing?.stage!=='Resolved';
 if(closing&&!note)return error('Add a work note explaining the resolution.');
 const now=Date.now();
 if(editing&&data.due===Math.floor(editing.due/60000)*60000)data.due=editing.due;
 const display=(k,v)=>k==='due'?fmt(v):v||'—';
 const changes=Object.keys(data).filter(k=>editing?.[k]!==data[k]).map(k=>k+' '+(editing?display(k,editing[k])+' → ':'')+display(k,data[k]));
 if(!changes.length&&!note)return error('No changes to save.');
 const event={at:now,change:(editing?'':'Created · ')+changes.join(' · '),note,closed:closing};
 const record={...data,created:editing?.created??now,updated:now,resolved:resolved?(editing?.resolved??now):null,events:[...(editing?.events||[]),event]};
 if(team.active){
  if(!synced)return error('Wait for the team queue to reconnect.');
  $('save').disabled=true;
  $('close').disabled=true;
  $('editor').oncancel=e=>e.preventDefault();
  try{
   await team.save(editing?.id??null,editing?.events.length??0,data,note);
   team.announce();
   $('editor').close();
   notifySaved(!editing);
   if(page==='tickets'&&(!boardView||!editing))resetFilters();
   if(page==='monitor'||(resolved&&page!=='tickets'))location.hash='tickets';
   load();
  }catch(e){
   error(e.status===409?'Updated elsewhere. Copy your note, close and reopen the ticket.':
     e.status===403?'Your role does not allow this change.':'Save unconfirmed. Check the shared queue before retrying.');
   load();
  }finally{
   $('save').disabled=false;
   $('close').disabled=false;
   $('editor').oncancel=null;
  }
  return;
 }
 const tx=db.transaction('tickets','readwrite'),store=tx.objectStore('tickets');
 let conflict=false;
 $('save').disabled=true;
 tx.onabort=()=>{$('save').disabled=false;error(conflict?'Another tab updated this ticket. Copy any notes and reopen it.':'Save failed. Check available storage.');};
 tx.oncomplete=()=>{
  $('save').disabled=false;
  $('editor').close();
  notifySaved(!editing);
  channel?.postMessage('updated');
  load();
  if(page==='tickets'&&(!boardView||!editing))resetFilters();
  if(page==='monitor'||(resolved&&page!=='tickets'))location.hash='tickets';
 };
 if(!editing)store.add(record);
 else{
  const previous=editing;
  const request=store.get(previous.id);
  request.onsuccess=()=>{
   if(request.result?.events.length!==previous.events.length){conflict=true;tx.abort();return;}
   store.put({...record,id:previous.id});
  };
 }
};
let toastTimer;
function notifySaved(created){
 const toast=$('toast');
 toast.textContent=created?'✓ Ticket created':'✓ Ticket updated';
 toast.hidden=false;
 clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>toast.hidden=true,2800);
}

let mode=appearance.read('chart')==='line'?'line':'bars';
function showDay(date,label){
 const entries=[];
 for(const t of tickets){
  if(day(t.created)===date)entries.push({t,at:t.created,event:'Created'});
  for(const e of t.events)if(e.closed&&day(e.at)===date)entries.push({t,at:e.at,event:'Resolved'});
 }
 $('dayTitle').textContent='Activity · '+label;
 const list=$('dayList');
 list.replaceChildren();
 if(!entries.length)list.textContent='No tickets created or resolved on this day.';
 for(const {t,at,event} of entries.sort((a,b)=>b.at-a.at)){
  const button=document.createElement('button');
  button.textContent=number(t.id)+' · '+t.subject;
  const meta=document.createElement('span');
  meta.textContent=event+' · '+new Date(at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  button.append(meta);
  button.onclick=()=>{$('dayDetail').close();edit(tickets.find(item=>item.id===t.id));};
  list.append(button);
 }
 $('dayDetail').showModal();
}
$('dayClose').onclick=()=>$('dayDetail').close();
function interactivePlot(points){
 const line=mode==='line';
 $('bars').setAttribute('aria-pressed',String(!line));
 $('trend').setAttribute('aria-pressed',String(line));
 $('volume').classList.toggle('line',line);
 const plot=$('volume').querySelector('.plot');
 plot.querySelectorAll('.bar').forEach((bar,i)=>{
  bar.setAttribute('role','button');
  bar.setAttribute('aria-haspopup','dialog');
  bar.onclick=()=>showDay(points[i].date,points[i].label);
  bar.onkeydown=e=>{
   if(e.key==='Enter'||e.key===' '){e.preventDefault();bar.click();}
   if(e.key==='ArrowRight')bar.nextElementSibling?.focus();
   if(e.key==='ArrowLeft')bar.previousElementSibling?.focus();
  };
 });
 if(!line)return;
 const top=Math.max(1,Math.ceil(Math.max(...points.flatMap(p=>p.values))/4))*4;
 const paths=['var(--accent)','var(--second)'].map((color,index)=>{
  const path=points.map((p,i)=>(i?'L':'M')+(i+.5)*100/points.length+' '+(100-p.values[index]*100/top)).join(' ');
  return '<path pathLength="1" stroke="'+color+'" d="'+path+'"/>';
 });
 plot.insertAdjacentHTML('beforeend','<svg aria-hidden="true" class="series" viewBox="0 0 100 100" preserveAspectRatio="none">'+paths.join('')+'</svg>');
}
for(const [key,value] of [['bars','bars'],['trend','line']]){
 $(key).onclick=()=>{mode=value;appearance.save('chart',mode);dashboard();};
}
function ringPreview(counts){
 const center=$('ring').firstElementChild;
 const total=center.innerHTML;
 $('stages').querySelectorAll('button').forEach((b,i)=>{
  const highlight=()=>{
   center.innerHTML='<strong>'+(tickets.length?Math.round(counts[i]*100/tickets.length)+'%':'0')+'</strong>'+stages[i];
   $('ring').style.background=counts[i]?'conic-gradient('+colors[i]+' '+100*counts[i]/tickets.length+'%,var(--line) 0)':'var(--line)';
  };
  const original=$('ring').style.background;
  const reset=()=>{center.innerHTML=total;$('ring').style.background=original;};
  b.onpointerenter=b.onfocus=highlight;
  b.onpointerleave=b.onblur=reset;
 });
}

function plot(node,points){
 const top=Math.max(1,Math.ceil(Math.max(...points.flatMap(p=>p.values))/4));
 node.style.setProperty('--axis',Math.max(26,String(top*4).length*8+7)+'px');
 const labels=Array.from({length:5},(_,i)=>'<div class="tick" style="bottom:'+i*25+'%"><span>'+i*top+'</span></div>');
 const bars=points.map(({label,values,hint,failed},i)=>'<div class="bar" tabindex="0" aria-label="'+esc(hint)+'">'+values.map(n=>'<b style="height:'+n*25/top+'%;'+(failed?'background:#bf483a;min-height:5px':'')+'"></b>').join('')+'<span>'+(i%Math.ceil(points.length/7)===0?label:'')+'</span></div>');
 node.innerHTML='<div class="plot">'+labels.join('')+bars.join('')+'</div>';
}
function dashboard(){
 const counts=stages.map(s=>tickets.filter(t=>t.stage===s).length);
 const cards=[['Active tickets',tickets.filter(active).length,'ticket',0,'Active'],['Waiting',counts[2],'clock',2,'Waiting'],['Overdue',tickets.filter(late).length,'alert',4,'Overdue'],['Resolved',counts[3],'check',3,'Resolved']];
 $('stats').innerHTML=cards.map(([title,n,symbol,i,status])=>'<button data-filter="'+status+'">'+title+'<strong>'+n+'</strong><i style="--bg:'+(backgrounds[i]||'#ffedeb')+';--fg:'+(colors[i]||'#bf483a')+'">'+icon(symbol)+'</i></button>').join('');
 let start=0;
 const slices=counts.map((n,i)=>{
  const from=start;
  start+=100*n/(tickets.length||1);
  return colors[i]+' '+from+'% '+start+'%';
 });
 $('ring').style.background=tickets.length?'conic-gradient('+slices.join(',')+')':'var(--line)';
 $('ring').innerHTML='<div><strong>'+tickets.length+'</strong>Total</div>';
 $('stages').innerHTML=stages.map((s,i)=>'<button data-filter="'+s+'"><i style="--c:'+colors[i]+'"></i>'+s+'<b>'+counts[i]+'</b></button>').join('');
 ringPreview(counts);
 breakdown();
 const days=Number($('range').value);
 const points=new Map();
 for(let i=days-1;i>=0;i--){
  const d=new Date();d.setDate(d.getDate()-i);
  points.set(day(d),{date:day(d),label:d.toLocaleDateString('en-GB',{day:'numeric',month:'short'}),values:[0,0]});
 }
 for(const t of tickets){
  if(points.has(day(t.created)))points.get(day(t.created)).values[0]++;
  for(const e of t.events)if(e.closed&&points.has(day(e.at)))points.get(day(e.at)).values[1]++;
 }
 $('volume').classList.toggle('blank',![...points.values()].some(p=>p.values.some(Boolean)));
 plot($('volume'),[...points.values()].map(p=>({...p,hint:p.label+' · '+p.values[0]+' created, '+p.values[1]+' resolved'})));
 interactivePlot([...points.values()]);
}
function queue(){
 const full=page==='tickets';
 $('filters').hidden=!full;
 $('view').hidden=full;
 options($('owner'),[...new Set(['Unassigned',...tickets.map(owner)])].sort(),'All owners');
 const status=full?$('status').value:'Active';
 const term=$('search').value.trim().toLowerCase();
 const list=tickets.filter(t=>{
  if(['Due soon','On track'].includes(status)){if(riskOf(t)!==status)return false;}
  else if(status==='Active'?!active(t):status==='Overdue'?!late(t):status&&status!==t.stage)return false;
  if(!full)return true;
  return (!$('owner').value||owner(t)===$('owner').value)&&(!$('priority').value||t.priority===$('priority').value)&&[t.subject,t.order,number(t.id),owner(t)].join(' ').toLowerCase().includes(term);
 });
 const rank=t=>priorities.indexOf(t.priority);
 list.sort((a,b)=>full&&$('sort').value==='auto'?triage(a,b):full&&$('sort').value==='recent'?b.updated-a.updated:
   Number(active(b))-Number(active(a))||(full&&$('sort').value==='high'?rank(a)-rank(b):0)||a.due-b.due);
 $('queueTitle').textContent=full?'Tickets ('+list.length+')':'Active queue';
 drawBoard(list,full);
 const visible=full?list:list.slice(0,6);
 $('rows').innerHTML=visible.map(t=>{
  const i=stages.indexOf(t.stage);
  return '<tr><td><button data-id="'+t.id+'">'+esc(t.subject)+'</button><span>'+number(t.id)+' · '+esc(t.order)+senderLabel(t)+'</span></td><td>'+esc(t.priority)+'</td><td><em style="--bg:'+backgrounds[i]+';--fg:'+['#33589a','#64469c','#87540d','#096654'][i]+'">'+esc(t.stage)+'</em></td><td>'+esc(owner(t))+'</td><td class="'+(late(t)?'late':'')+'">'+slaTag(t)+'<br><span>'+fmt(t.due)+'</span>'+'</td></tr>';
 }).join('');
 $('queue').classList.toggle('noRows',!visible.length);
 $('empty').hidden=!!visible.length;
 $('empty').innerHTML=!tickets.length?'<div class="inbox">'+icon('ticket')+'</div><div><strong>Your queue is clear</strong>New support tickets will appear here.<br><button id="first">Create your first ticket →</button></div>':full?'No matching tickets.':'All tickets resolved.';
 if($('first'))$('first').onclick=()=>edit();
 if(team.active&&!synced)$('empty').textContent='Waiting for the shared queue…';
 else if(team.role==='viewer'&&!tickets.length)$('empty').textContent='No shared tickets yet.';
}
$('rows').onclick=e=>{if(e.target.dataset.id)edit(tickets.find(t=>String(t.id)===e.target.dataset.id))};
function resetFilters(){
 for(const k of ['status','owner','priority','search'])$(k).value='';
 $('sort').value='auto';
}
function openQueue(s=''){
 resetFilters();$('status').value=s;location.hash='tickets';route();
}
$('dashboard').onclick=e=>{
 const button=e.target.closest('[data-filter]');
 if(button)openQueue(button.dataset.filter);
};
document.querySelector('#rail a[href="#tickets"]').onclick=()=>openQueue();
$('view').onclick=()=>openQueue();
$('clear').onclick=()=>{resetFilters();queue()};
$('filters').onchange=queue;
$('range').onchange=dashboard;
$('search').oninput=()=>{if(page!=='tickets')location.hash='tickets';else queue()};
document.addEventListener('keydown',e=>{
 if(e.key==='/'&&!document.querySelector('dialog[open]')&&e.target!==$('search')){e.preventDefault();$('search').focus();}
});
$('export').onclick=()=>{
 if(!tickets.length){alert('No tickets to export.');return;}
 const csv=v=>{const s=String(v);return '"'+(/^[\s=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'};
 const rows=tickets.map(t=>[number(t.id),t.subject,t.order,t.amount,t.priority,t.stage,owner(t),...['created','due','resolved','updated'].map(k=>t[k]?new Date(t[k]).toISOString():''),JSON.stringify(t.events)].map(csv).join(','));
 const a=document.createElement('a');
 a.download='aegis-tickets.csv';
 a.href=URL.createObjectURL(new Blob(['ticket,subject,order,amount_inr,priority,status,owner,created_utc,due_utc,resolved_utc,updated_utc,activity_json\r\n'+rows.join('\r\n')],{type:'text/csv'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
};
const checks=[];
const percent=(count,total)=>total?Math.round(count/total*100)+'%':'—';
const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
const metrics=items=>items.map(([title,value])=>'<div>'+title+'<strong>'+value+'</strong></div>').join('');
function monitoring(){
 const successful=checks.filter(c=>c.ok);
 const last=checks.at(-1);
 $('samples').innerHTML=metrics([['Checks',checks.length],['Success rate',percent(successful.length,checks.length)],['Failed checks',checks.length-successful.length],['Avg. successful',successful.length?Math.round(mean(successful.map(c=>c.ms)))+' ms':'—']]);
 plot($('latency'),checks.map(c=>({values:[c.ms],label:c.label,hint:c.label+' · '+c.status+' · '+c.ms+' ms',failed:!c.ok})));
 $('healthDetail').textContent=last?'Latest check at '+last.label+' · '+last.status+' · '+last.ms+' ms. Last 30 checks in this tab. Red bars indicate failures.':'Waiting for the first check…';
 const done=tickets.filter(t=>!active(t));
 const average=mean(done.map(t=>t.resolved-t.created));
 $('performance').innerHTML=metrics([['Resolved',done.length],['On time',percent(done.filter(t=>t.resolved<=t.due).length,done.length)],['Average duration',average===null?'—':average<60000?'<1 min':average<3600000?Math.round(average/60000)+' min':(average/3600000).toFixed(1)+' h'],['Past due now',tickets.filter(late).length]]);
}
async function probe(){
 if($('probe').disabled)return;
 $('probe').disabled=true;
 $('refresh').disabled=true;
 $('refresh').textContent='Checking…';
 const start=performance.now();
 let ok=false,status='Network error';
 try{
  const response=await fetch((window.API_ORIGIN||'')+'/api/health',{cache:'no-store',signal:AbortSignal.timeout(15000)});
  status='HTTP '+response.status;
  if(response.ok){
   status='Unexpected response';
   ok=(await response.json()).status==='ok';
   if(ok)status='Healthy';
  }
 }catch(e){if(e.name==='TimeoutError')status='Timed out';}
 const ms=Math.round(performance.now()-start);
 checks.push({ok,ms,status,label:new Date().toLocaleTimeString('en-GB')});
 if(checks.length>30)checks.shift();
 $('health').textContent=ok?'API healthy':'Check failed';
 $('health').className=ok?'ok':'down';
 $('health').title=status+' · '+ms+' ms';
 $('probe').disabled=false;
 $('refresh').disabled=false;
 $('refresh').textContent='Check now';
 $('probeState').textContent=ok?'Healthy':'Failed';
 $('probeState').classList.toggle('failure',!ok);
 $('reading').innerHTML=ok?ms+' <small>ms</small>':'—';
 $('checked').textContent='Checked '+checks.at(-1).label;
 $('probeTrail').innerHTML='<i></i>'.repeat(30-checks.length)+checks.map(c=>'<i class="'+(c.ok?'success':'fail')+'" title="'+c.label+' · '+c.status+' · '+c.ms+' ms"></i>').join('');
 if(page==='monitor')monitoring();
}
$('refresh').onclick=$('probe').onclick=probe;
let viewChoice=null;
function workspace(){
 const home=page==='dashboard';
 const work=home && !(viewChoice ?? (tickets.length>0));
 $('workbench').hidden=!work;
 $('analytics').hidden=work||!home;
 $('pulsePanel').hidden=!work;
 $('lower').classList.toggle('split',work);
 $('workTab').setAttribute('aria-pressed',String(work));
 $('dataTab').setAttribute('aria-pressed',String(!work));
 const count=tickets.filter(active).length;
 const overdue=tickets.filter(late).length;
 $('summary').textContent=page==='monitor'?'Track API checks and ticket resolution times.':count?count+' active ticket'+(count===1?'':'s')+' · '+overdue+' overdue':tickets.length?'All tickets resolved.':'Manage tickets, review refunds and track service health.';
 if(home&&!work)dashboard();
}
$('workTab').onclick=()=>{viewChoice=false;workspace();};
$('dataTab').onclick=()=>{viewChoice=true;workspace();};
function render(){
 $('date').textContent=new Date().toLocaleDateString('en-GB',{weekday:'long',month:'short',day:'numeric',year:'numeric'});
 $('badge').textContent=tickets.filter(active).length;
 $('create').hidden=team.role==='viewer'||(team.active&&!synced);
 workspace();
 assistant.refresh();
 notices();
 if(page==='monitor')monitoring();else queue();
}
function senderLabel(t){
 return t.last_sender==='Customer'?' · Customer wrote':t.last_sender==='Support'?' · Support replied':'';
}
function route(){
 const hash=location.hash.slice(1);
 if(hash==='assistant'){
  history.replaceState(null,'',location.pathname+location.search+(boardView?'#board':page==='dashboard'?'':'#'+page));
  if(!document.querySelector('dialog[open]'))assistant.open();
 }
 if(hash==='assistant'&&$('date').textContent)return;
 boardView=hash==='board';
 page=boardView?'tickets':['tickets','monitor'].includes(hash)?hash:'dashboard';
 if(page!=='tickets')resetFilters();
 $('title').textContent={dashboard:'Operations overview',tickets:'Ticket queue',monitor:'Monitoring'}[page];
 if(boardView)$('title').textContent='Ticket board';
 document.body.classList.toggle('issuesPage',page==='tickets');
 $('crumb').textContent=page==='dashboard'?'Dashboard':$('title').textContent;
 $('dashboard').hidden=page!=='dashboard';
 $('queue').hidden=page==='monitor';
 $('monitor').hidden=page!=='monitor';
 document.querySelectorAll('#rail nav a').forEach(a=>{const on=a.hash==='#'+(boardView?'board':page);a.classList.toggle('on',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 render();
 if(hash.startsWith('new?')){
  history.replaceState(null,'',location.pathname);
  const start=()=>edit(null,new URLSearchParams(hash.slice(4)));
  if(team.active&&!synced)document.addEventListener('queueLoaded',start,{once:true});else start();
 }
}
if(!team.locked){
setupBoard();initTour();initExperiment();
assistant.init();
window.onhashchange=route;
route();
probe();
setInterval(()=>{if(!document.hidden){if(!moving)render();probe();}},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(db||team.active)load();probe();}});
}

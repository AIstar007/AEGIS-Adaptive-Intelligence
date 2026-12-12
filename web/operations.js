'use strict';
const $ = id => document.getElementById(id);
const icons = {
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 ticket:'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4z M15 5v3m0 3v2m0 3v3',
 shield:'M12 2 3 6q0 12 9 16 9-4 9-16z M8 11l3 3 5-5',
 pulse:'M2 12h5l3-9 4 18 3-9h5',
 lab:'M9 3h6m-5 0v7L4 20q0 1 1 1h14q1 0 1-1l-6-10V3M8 14h8',
 download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 disk:'M3 6a9 3 0 1 0 18 0 9 3 0 1 0-18 0v12a9 3 0 1 0 18 0V6M3 12a9 3 0 1 0 18 0',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 plus:'M12 4v16M4 12h16',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
 check:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
 alert:'M12 3 2 21h20zM12 9v5m0 3v.1'
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(n=>n.insertAdjacentHTML('afterbegin',icon(n.dataset.icon)));
const stages=['Open','In progress','Waiting','Resolved'];
const priorities=['Urgent','High','Normal','Low'];
const colors=['#5379d0','#7761b7','#cc8122','#128779'];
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
options($('status'),['Active','Overdue',...stages],'All statuses');
options($('priority'),priorities,'All priorities');
let tickets=[],page='dashboard',editing=null,db;
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('aegis-queue'):null;
function warn(message){$('alert').hidden=false;$('alert').textContent=message;}
function load(){
 const q=db.transaction('tickets').objectStore('tickets').getAll();
 q.onsuccess=()=>{tickets=q.result;render()};
 q.onerror=()=>warn('Could not read local tickets.');
}
try {
 const req=indexedDB.open('aegis-operations',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('tickets',{keyPath:'id',autoIncrement:true});
 req.onsuccess=()=>{db=req.result;load();if(channel)channel.onmessage=load;};
 req.onerror=()=>warn('Local ticket storage unavailable. Enable site storage.');
} catch { warn('Local ticket storage unavailable. Enable site storage.'); }
const number=id=>'RF-'+String(id).padStart(5,'0');
function edit(t=null,params=new URLSearchParams()){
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
 $('reviewLink').hidden=!t;
 if(t)$('reviewLink').href='/review.html#'+new URLSearchParams({order:t.order,amount:t.amount});
 $('activity').innerHTML=t?'<h3>Activity</h3>'+[...t.events].reverse().map(e=>'<div><b>'+fmt(e.at)+'</b> · '+esc(e.change)+'\n'+esc(e.note)+'</div>').join(''):'';
 $('editor').showModal();
 $('editor').scrollTop=0;
}
$('reviewLink').onclick=e=>{
 if(editing && (field('note').value.trim()||['order','subject','amount','priority','stage','owner'].some(k=>field(k).value!==editing[k])) && !confirm('Open the saved order and discard unsaved changes?'))e.preventDefault();
};
$('create').onclick=()=>edit();
$('close').onclick=()=>$('editor').close();
form.onsubmit=e=>{
 e.preventDefault();
 const error=m=>$('error').textContent=m;
 if(!db)return error('Storage unavailable. Ticket was not saved.');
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
 const display=(k,v)=>k==='due'?fmt(v):v||'—';
 const changes=Object.keys(data).filter(k=>editing?.[k]!==data[k]).map(k=>k+' '+(editing?display(k,editing[k])+' → ':'')+display(k,data[k]));
 if(!changes.length&&!note)return error('No changes to save.');
 const event={at:now,change:(editing?'':'Created · ')+changes.join(' · '),note,closed:closing};
 const record={...data,created:editing?.created??now,updated:now,resolved:resolved?(editing?.resolved??now):null,events:[...(editing?.events||[]),event]};
 const tx=db.transaction('tickets','readwrite'),store=tx.objectStore('tickets');
 let conflict=false;
 $('save').disabled=true;
 tx.onabort=()=>{$('save').disabled=false;error(conflict?'Another tab updated this ticket. Copy any notes and reopen it.':'Save failed. Check available storage.');};
 tx.oncomplete=()=>{
  $('save').disabled=false;
  $('editor').close();
  channel?.postMessage('updated');
  load();
  if(page==='tickets')resetFilters();
  if(page==='monitor'||resolved)location.hash='tickets';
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
 $('ring').style.background=tickets.length?'conic-gradient('+slices.join(',')+')':'#e9eff2';
 $('ring').innerHTML='<div><strong>'+tickets.length+'</strong>Total</div>';
 $('stages').innerHTML=stages.map((s,i)=>'<button data-filter="'+s+'"><i style="--c:'+colors[i]+'"></i>'+s+'<b>'+counts[i]+'</b></button>').join('');
 const days=Number($('range').value);
 const points=new Map();
 for(let i=days-1;i>=0;i--){
  const d=new Date();d.setDate(d.getDate()-i);
  points.set(day(d),{label:d.toLocaleDateString('en-GB',{day:'numeric',month:'short'}),values:[0,0]});
 }
 for(const t of tickets){
  if(points.has(day(t.created)))points.get(day(t.created)).values[0]++;
  for(const e of t.events)if(e.closed&&points.has(day(e.at)))points.get(day(e.at)).values[1]++;
 }
 $('volume').classList.toggle('blank',![...points.values()].some(p=>p.values.some(Boolean)));
 plot($('volume'),[...points.values()].map(p=>({...p,hint:p.label+' · '+p.values[0]+' created, '+p.values[1]+' resolved'})));
}
function queue(){
 const full=page==='tickets';
 $('filters').hidden=!full;
 $('view').hidden=full;
 options($('owner'),[...new Set(tickets.map(owner))].sort(),'All owners');
 const status=full?$('status').value:'Active';
 const term=$('search').value.trim().toLowerCase();
 const list=tickets.filter(t=>{
  if(status==='Active'?!active(t):status==='Overdue'?!late(t):status&&status!==t.stage)return false;
  if(!full)return true;
  return (!$('owner').value||owner(t)===$('owner').value)&&(!$('priority').value||t.priority===$('priority').value)&&[t.subject,t.order,number(t.id),owner(t)].join(' ').toLowerCase().includes(term);
 });
 const rank=t=>priorities.indexOf(t.priority);
 list.sort((a,b)=>full&&$('sort').value==='recent'?b.updated-a.updated:
   Number(active(b))-Number(active(a))||(full&&$('sort').value==='high'?rank(a)-rank(b):0)||a.due-b.due);
 $('queueTitle').textContent=full?'Tickets ('+list.length+')':'Active queue';
 const visible=full?list:list.slice(0,6);
 $('rows').innerHTML=visible.map(t=>{
  const i=stages.indexOf(t.stage);
  return '<tr><td><button data-id="'+t.id+'">'+esc(t.subject)+'</button><span>'+number(t.id)+' · '+esc(t.order)+'</span></td><td>'+esc(t.priority)+'</td><td><em style="--bg:'+backgrounds[i]+';--fg:'+['#33589a','#64469c','#87540d','#096654'][i]+'">'+esc(t.stage)+'</em></td><td>'+esc(owner(t))+'</td><td class="'+(late(t)?'late':'')+'">'+(late(t)?'Overdue · ':'')+fmt(t.due)+'</td></tr>';
 }).join('');
 $('empty').hidden=!!visible.length;
 $('empty').innerHTML=!tickets.length?'<strong>No tickets yet</strong>Start with a <button id="first">new ticket</button> or <a href="/review.html">check a refund</a>.':full?'No matching tickets.':'All tickets resolved.';
 if($('first'))$('first').onclick=()=>edit();
}
$('rows').onclick=e=>{if(e.target.dataset.id)edit(tickets.find(t=>String(t.id)===e.target.dataset.id))};
function resetFilters(){
 for(const k of ['status','owner','priority','search'])$(k).value='';
 $('sort').value='due';
}
function openQueue(s=''){
 resetFilters();$('status').value=s;location.hash='tickets';route();
}
$('dashboard').onclick=e=>{
 const button=e.target.closest('[data-filter]');
 if(button)openQueue(button.dataset.filter);
};
document.querySelector('nav a[href="#tickets"]').onclick=()=>openQueue();
$('view').onclick=()=>openQueue();
$('clear').onclick=()=>openQueue();
$('filters').onchange=queue;
$('range').onchange=dashboard;
$('search').oninput=()=>{if(page!=='tickets')location.hash='tickets';else queue()};
document.addEventListener('keydown',e=>{
 if(e.key==='/'&&!$('editor').open&&e.target!==$('search')){e.preventDefault();$('search').focus();}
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
 if(page==='monitor')monitoring();
}
$('probe').onclick=probe;
function render(){
 $('date').textContent=new Date().toLocaleDateString('en-GB',{weekday:'long',month:'short',day:'numeric',year:'numeric'});
 $('badge').textContent=tickets.filter(active).length;
 if(page==='dashboard')dashboard();
 if(page==='monitor')monitoring();else queue();
}
function route(){
 const hash=location.hash.slice(1);
 page=['tickets','monitor'].includes(hash)?hash:'dashboard';
 if(page!=='tickets')resetFilters();
 $('title').textContent={dashboard:'Dashboard',tickets:'Ticket queue',monitor:'Monitoring'}[page];
 $('dashboard').hidden=page!=='dashboard';
 $('queue').hidden=page==='monitor';
 $('monitor').hidden=page!=='monitor';
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.hash==='#'+page));
 render();
 if(hash.startsWith('new?')){
  history.replaceState(null,'',location.pathname);
  edit(null,new URLSearchParams(hash.slice(4)));
 }
}
window.onhashchange=route;
route();
probe();
setInterval(()=>{if(!document.hidden){render();probe();}},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(db)load();probe();}});

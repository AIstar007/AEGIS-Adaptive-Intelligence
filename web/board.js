'use strict';
// Deadlines use elapsed time, including Waiting. The calculated urgency is a floor.
function riskOf(t,now=Date.now()){
 if(!active(t))return 'Resolved';
 if(t.due<=now)return 'Overdue';
 return t.due-now<=14400000?'Due soon':'On track';
}
function urgency(t){
 const floor={'Overdue':0,'Due soon':1,'On track':3};
 return active(t)?Math.min(priorities.indexOf(t.priority),floor[riskOf(t)]):4;
}
function triage(a,b){
 return urgency(a)-urgency(b)||a.due-b.due||a.id-b.id;
}
function countdown(t){
 if(!active(t))return t.resolved<=t.due?'Met SLA':'Resolved late';
 const delta=t.due-Date.now(),mins=Math.ceil(Math.abs(delta)/60000);
 const time=mins>=1440?Math.floor(mins/1440)+'d '+Math.floor(mins%1440/60)+'h':
   mins>=60?Math.floor(mins/60)+'h '+mins%60+'m':mins+'m';
 return delta<=0?'Overdue · '+time:time+' left';
}
function slaTag(t){
 return '<b class="sla" data-clock="'+t.id+'" data-risk="'+riskOf(t)+'" title="Due '+fmt(t.due)+'">'+countdown(t)+'</b>';
}
function timeline(t){
 $('logControls').hidden=!t;
 const button=$('notesOnly');
 function show(only){
  button.setAttribute('aria-pressed',String(only));
  const events=t?[...t.events].reverse().filter(e=>!only||e.note):[];
  $('activity').innerHTML=events.map(e=>{
   const change=e.change.replace(/due → (\d{12,13})(?= · )/g,(_,n)=>'due → '+fmt(+n));
   return '<div><b>'+fmt(e.at)+'</b><small>'+esc(change)+'</small>'+(e.note?'<p>'+esc(e.note)+'</p>':'')+'</div>';
  }).join('')||(t?'No comments yet.':'');
 }
 button.onclick=()=>show(button.getAttribute('aria-pressed')!=='true');
 show(false);
}
function breakdown(){
 const groups=new Map();
 const statuses=['Overdue','Due soon','On track'];
 for(const t of tickets.filter(active)){
  const name=owner(t);
  if(!groups.has(name))groups.set(name,[0,0,0]);
  groups.get(name)[statuses.indexOf(riskOf(t))]++;
 }
 const total=counts=>counts.reduce((a,b)=>a+b,0);
 const rows=[...groups].sort((a,b)=>total(b[1])-total(a[1]));
 const max=rows.length?total(rows[0][1]):1;
 const bar=(counts,scale)=>'<span class="meter">'+counts.map((n,i)=>'<i data-risk="'+statuses[i]+'" style="width:'+100*n/scale+'%"></i>').join('')+'</span>';
 $('workload').innerHTML=rows.map(([name,counts])=>'<button data-person="'+esc(name)+'" title="'+counts[0]+' overdue · '+counts[1]+' due soon"><span>'+esc(name)+'</span>'+bar(counts,max)+'<b>'+total(counts)+'</b></button>').join('')||'<p>No active tickets.</p>';
 const sums=statuses.map((_,i)=>rows.reduce((n,row)=>n+row[1][i],0));
 $('risk').innerHTML=bar(sums,total(sums)||1)+statuses.map((status,i)=>'<button data-filter="'+status+'"><i data-risk="'+status+'"></i>'+status+(i===1?' · next 4h':'')+'<b>'+sums[i]+'</b></button>').join('');
}
let moving=null;
function canMove(t){
 return team.role!=='viewer'&&!(team.role==='agent'&&t.stage==='Resolved');
}
function moveCard(t,to){
 if(!t||!canMove(t)||to===t.stage||!stages.includes(to)||$('save').disabled)return;
 if(team.role==='agent'&&to==='Resolved')return;
 edit(t);
 if(!$('editor').open)return;
 field('stage').value=to;
 if(to==='Resolved'){field('note').focus();return;}
 form.requestSubmit();
}
function drawBoard(list,full){
 const enabled=full&&boardView;
 $('viewModes').hidden=!full;
 $('listTab').setAttribute('aria-pressed',String(!enabled));
 $('boardTab').setAttribute('aria-pressed',String(enabled));
 $('ticketList').hidden=enabled;
 $('board').hidden=!enabled;
 $('brief').hidden=!full;
 $('triageHint').hidden=!full||$('sort').value!=='auto';
 if(!full)return;
 const pending=list.filter(active).sort(triage);
 const soon=pending.filter(t=>riskOf(t)==='Due soon').length;
 const next=pending[0];
 $('briefText').textContent=next?pending.length+' active · '+pending.filter(late).length+' overdue · '+soon+' due within 4h. Next up under auto triage — '+number(next.id)+' · '+priorities[urgency(next)]+' · '+countdown(next):'No active tickets in this view.';
 $('nextIssue').hidden=!next;
 $('nextIssue').onclick=()=>edit(next);
 if(!enabled)return;
 const lanes=stages.map((s,i)=>{
  const items=list.filter(t=>t.stage===s);
  const cards=items.map(t=>{
   const movable=canMove(t);
   const tag=active(t)&&priorities[urgency(t)]!==t.priority?'<span class="boost">↑ '+priorities[urgency(t)]+' by deadline</span>':'';
   return '<div class="issue" draggable="'+movable+'" data-ticket="'+t.id+'"><div class="row"><b>'+number(t.id)+'</b><span>'+t.priority+'</span></div>'+
    '<button class="issueTitle">'+esc(t.subject)+'</button><div class="orderRef">'+esc(t.order)+senderLabel(t)+(t.amount?' · ₹'+esc(t.amount):'')+'</div>'+
    '<div class="assignee"><span>'+esc(owner(t).slice(0,1).toUpperCase())+'</span>'+esc(owner(t))+'</div>'+tag+slaTag(t)+
    (movable?'<select aria-label="Move '+number(t.id)+'"><option value="">Move to…</option>'+stages.filter(x=>x!==s&&!(x==='Resolved'&&team.role==='agent')).map(x=>'<option>'+x+'</option>').join('')+'</select>':'')+'</div>';
  }).join('');
  return '<section data-lane="'+s+'" style="--lane:'+colors[i]+'"><h3>'+s+' <span>'+items.length+'</span></h3>'+cards+(items.length?'':'<p>No tickets</p>')+'</section>';
 });
 $('board').innerHTML=lanes.join('');
}
function noticeItems(){
 const alerts=[];
 for(const t of tickets){
  const risk=riskOf(t);
  if(risk==='Overdue'||risk==='Due soon')alerts.push({t,key:risk+t.id+'-'+t.due,label:risk+' · '+fmt(t.due),at:t.due});
 }
 alerts.sort((a,b)=>a.at-b.at);
 const recent=tickets.flatMap(t=>t.events.slice(-20).map(e=>({
  t,key:'update'+t.id+'-'+e.at,label:(e.closed?'Resolved':e.at===t.created?'Created':e.note?'Comment added':'Updated')+' · '+fmt(e.at),at:e.at
 }))).sort((a,b)=>b.at-a.at).slice(0,30);
 return alerts.concat(recent);
}
let readKeys=new Set();
function notices(){
 const items=noticeItems();
 const key='seen.'+team.scope;
 try{readKeys=new Set(JSON.parse(appearance.read(key)||'[]'));}catch{}
 const unread=items.filter(a=>!readKeys.has(a.key)).length;
 $('unread').hidden=!unread;
 $('unread').textContent=unread>99?'99+':unread;
 const mark=index=>{
  const keys=items.filter((a,i)=>index===null||index===i||readKeys.has(a.key)).map(a=>a.key);
  appearance.save(key,JSON.stringify(keys));
  notices();
 };
 $('readAll').disabled=!unread;
 $('readAll').onclick=()=>mark(null);
 $('feed').innerHTML=items.map(({t,key,label},i)=>'<button data-index="'+i+'" class="'+(readKeys.has(key)?'seen':'fresh')+'">'+number(t.id)+' · '+esc(t.subject)+'<span>'+label+'</span></button>').join('')||'<p>You’re all caught up.</p>';
 $('feed').onclick=e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const i=+b.dataset.index;
  mark(i);
  $('notices').close();
  edit(items[i].t);
 };
}
function setupBoard(){
 $('listTab').onclick=()=>location.hash='tickets';
 $('boardTab').onclick=()=>location.hash='board';
 $('syncState').textContent=team.active?'Team · 30s refresh':'Local workspace';
 $('bell').onclick=()=>{notices();$('notices').showModal();};
 $('dismiss').onclick=()=>$('notices').close();
 $('workload').onclick=e=>{
  const b=e.target.closest('[data-person]');
  if(b){openQueue('Active');$('owner').value=b.dataset.person;queue();}
 };
 const board=$('board');
 const ticket=e=>tickets.find(t=>t.id===Number(e.target.closest('[data-ticket]')?.dataset.ticket));
 board.onclick=e=>{if(e.target.closest('.issueTitle'))edit(ticket(e));};
 board.onchange=e=>{if(e.target.matches('select')){const to=e.target.value;e.target.value='';moveCard(ticket(e),to);}};
 board.ondragstart=e=>{
  moving=ticket(e);
  if(!moving||!canMove(moving)||e.target.matches('select')){moving=null;e.preventDefault();return;}
  e.dataTransfer.effectAllowed='move';
  e.dataTransfer.setData('text/plain',number(moving.id));
 };
 function clear(){board.querySelector('.target')?.classList.remove('target');}
 board.ondragover=e=>{
  const lane=e.target.closest('[data-lane]');
  clear();
  if(!moving||!lane||lane.dataset.lane===moving.stage||(team.role==='agent'&&lane.dataset.lane==='Resolved'))return;
  e.preventDefault();
  lane.classList.add('target');
 };
 board.ondrop=e=>{
  e.preventDefault();clear();
  moveCard(moving,e.target.closest('[data-lane]')?.dataset.lane);
  moving=null;
 };
 board.ondragend=()=>{clear();moving=null;};
 setInterval(()=>{
  if(document.hidden)return;
  const map=new Map(tickets.map(t=>[String(t.id),t]));
  let refresh=false;
  for(const node of document.querySelectorAll('[data-clock]')){
   const t=map.get(node.dataset.clock);
   if(!t)continue;
   if(node.dataset.risk!==riskOf(t))refresh=true;
   node.dataset.risk=riskOf(t);
   node.textContent=countdown(t);
  }
  if(refresh&&!moving)render();
 },10000);
}

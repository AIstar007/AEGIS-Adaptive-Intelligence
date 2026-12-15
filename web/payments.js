'use strict';
if(team.active)(()=>{
 const get=id=>document.getElementById(id);
 const format=n=>(n/100).toLocaleString('en-IN',{style:'currency',currency:'INR'});
 const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
 const notice=msg=>get('notice').textContent=msg;
 const viewer=team.role==='viewer',supervisor=team.role==='supervisor';
 let rows=[],selected=null,busy=false,expires=0,revision=0;
 get('welcome').hidden=true;
 get('lab').hidden=false;
 document.querySelector('#rail .local').textContent='Test ledger · '+team.role;
 function amount(id,zero=false){
  const value=parseAmount(get(id).value.trim());
  if(value>9999999999||(!zero&&!value))throw Error('Enter '+(zero?'₹0':'₹0.01')+' to ₹99,999,999.99.');
  return value;
 }
 function list(){
  const term=get('filter').value.trim().toUpperCase(),state=get('state').value;
  const matches=rows.filter(t=>(!state||t.state===state)&&[t.reference,t.receipt||''].some(s=>s.includes(term)));
  const ledger=get('ledger');
  ledger.replaceChildren(...matches.map(t=>{
   const b=node('button','');
   b.dataset.state=t.state;
   b.setAttribute('aria-pressed',String(t.id===selected));
   b.append(node('b',t.reference),node('strong',format(t.amount)),node('span',t.method+' · '+new Date(t.created).toLocaleString()),node('em',t.state));
   b.onclick=()=>choose(t.id);
   return b;
  }));
  if(!matches.length)ledger.textContent=rows.length?'No matching transactions.':'No tests yet. Create a test checkout to begin.';
 }
 function choose(id){
  if(busy)return;
  selected=id;notice('');get('match').reset();render();
  if(id&&matchMedia('(max-width:990px)').matches)get('details').scrollIntoView({block:'start'});
 }
 function clock(){
  if(!expires)return;
  const left=Math.max(0,Math.ceil((expires-Date.now())/1000));
  get('expiry').textContent=left?'Expires in '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'Link expired';
  if(!left){get('qrBox').hidden=true;expires=0;sync();}
 }
 function render(){
  const count=s=>rows.filter(t=>t.state===s).length;
  get('pendingCount').textContent=count('Pending');
  get('unmatched').textContent=count('Collected');
  get('exceptions').textContent=count('Mismatch');
  get('total').textContent=format(rows.reduce((n,t)=>n+(t.state==='Reconciled'?t.amount:0),0));
  list();
  const t=rows.find(x=>x.id===selected);
  get('start').hidden=viewer||!!t;
  get('details').hidden=!t;
  get('simulate').removeAttribute('href');
  get('qr').replaceChildren();
  expires=0;
  if(!t)return;
  get('orderName').textContent=t.reference;
  get('summary').textContent=t.method+' · '+format(t.amount)+' · '+t.state;
  const pending=t.state==='Pending',match=['Collected','Mismatch'].includes(t.state);
  get('match').hidden=!supervisor||!match;
  get('cancel').hidden=viewer||!pending;
  get('collect').hidden=viewer||!pending||t.method!=='COD';
  get('qrBox').hidden=!pending||viewer||!t.secret;
  if(!get('qrBox').hidden){
   const link=location.origin+'/simulate.html#'+t.secret;
   const qr=qrcode(0,'M');
   qr.addData(link);qr.make();
   get('qr').innerHTML=qr.createSvgTag(5,20);
   get('simulate').href=link;
   expires=Date.parse(t.expires);clock();
  }
  get('instruction').textContent=t.state==='Mismatch'?'Amounts differ. Check the test statement and retry.':
   match?'A supervisor must compare the test statement before reconciliation.':
   t.state==='Reconciled'?'Test amounts matched. No funds moved.':viewer?'Read-only access.':'';
  get('events').replaceChildren(...t.events.slice().reverse().map(e=>{
   const item=node('li',e.state+(e.receipt?' · '+e.receipt+' · '+format(e.amount):''));
   item.append(node('span',e.actor+' · '+new Date(e.at).toLocaleString()));
   return item;
  }));
 }
 async function sync(op,p={}){
  if(busy)return;
  const seq=++revision;
  busy=!!op;
  let saved=false;
  try{
   if(op){
    await team.payments(op,p);
    saved=true;
    selected=p.id;
    get('filter').value=get('state').value='';
    get('match').reset();
    if(op==='start')get('start').reset();
    notice('');
   }
   const fresh=[];
   while(true){
    const page=await team.payments('list',{offset:fresh.length});
    if(seq!==revision)return;
    fresh.push(...page);
    if(page.length<100)break;
   }
   rows=Array.from(new Map(fresh.map(t=>[t.id,t])).values());
   if(get('notice').dataset.retry){notice('');delete get('notice').dataset.retry;}
   render();
  }catch(e){
   if(seq!==revision)return;
   if(e.status===403){rows=[];render();get('start').hidden=true;notice('Team access required. Check your role and sign in again.');}
   else if(e.status===409)notice('Order or statement already used, or the status changed. Refresh before retrying.');
   else if(e.status===410)notice('This test link has expired.');
   else{get('notice').dataset.retry='yes';notice(saved?'Saved. Refresh to load the result.':'Update unconfirmed. Refresh before retrying.');}
  }finally{if(seq===revision)busy=false;}
 }
 get('start').onsubmit=e=>{
  e.preventDefault();
  try{sync('start',{id:crypto.randomUUID(),reference:get('reference').value,method:get('method').value,amount:amount('amount')});}
  catch(err){notice(err.message);}
 };
 get('match').onsubmit=e=>{
  e.preventDefault();
  try{sync('reconcile',{id:selected,receipt:get('receipt').value,amount:amount('reported',true)});}
  catch(err){notice(err.message);}
 };
 get('collect').onclick=()=>sync('collect',{id:selected});
 get('cancel').onclick=()=>sync('cancel',{id:selected});
 get('back').onclick=()=>choose(null);
 get('filter').oninput=get('state').onchange=list;
 get('reload').onclick=()=>{notice('');sync();};
 get('start').hidden=viewer;
 sync();
 setInterval(clock,1000);
 setInterval(()=>{if(!document.hidden&&expires)sync();},5000);
 setInterval(()=>{if(!document.hidden&&!expires)sync();},30000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
})();

'use strict';
const el = id => document.getElementById(id);
const form = el('caseForm');
const amounts = ['paid','refunded','requested','threshold'];
const orderFields = ['order','paid','refunded'];
const key = 'aegis.reviews.v1';
const money = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
const format = paise => money.format(paise / 100);
let current = null;
let imported = new Map();

let shared=null,fetchId=0;
async function refreshReviews(){
 if(!team.active)return;
 const seq=++fetchId;
 try{
  const rows=[];
  while(true){
   const page=await team.tools('history',{offset:rows.length});
   if(seq!==fetchId)return;
   rows.push(...page);
   if(page.length<250)break;
  }
  shared=[...new Map(rows.map(r=>[r.id,r])).values()];
  el('reviewScope').textContent='Team history · '+team.role+' · '+shared.length+' saved reviews';
 }catch{
  if(seq!==fetchId)return;
  shared=null;
  el('reviewScope').textContent='Shared history unavailable. Check your connection and team sign-in.';
 }
 if(!el('history').hidden)render();
}
if(team.active){
 document.querySelector('#rail .local').textContent='Team reviews · '+team.role;
 document.querySelector('#history small').textContent='TEAM WORKSPACE';
 document.querySelector('#history .intro p').textContent='Saved reviews are shared with approved team members. Recheck to record a new assessment.';
 document.querySelector('#review .note').textContent='Manual assessment only. Saving a review does not verify a payment or issue a refund.';
 el('reviewScope').textContent='Loading shared reviews…';
 el('supervisor').disabled=team.role!=='supervisor';
 el('save').hidden=team.role==='viewer';
 refreshReviews();
 setInterval(()=>{if(!document.hidden)refreshReviews();},30000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshReviews();});
}
function reviews() {
 if(team.active){
  if(!shared)throw Error('Shared reviews unavailable');
  return shared;
 }
  const records = JSON.parse(localStorage.getItem(key) || '[]');
  if (!Array.isArray(records)) throw Error();
  return records;
}
function invalidate() {
  current = null;
  el('assessment').hidden = true;
  el('empty').hidden = false;
  el('problem').textContent = '';
  el('balance').textContent = '—';
  try {
    const r = readOrder(...orderFields.map(id=>el(id).value));
    el('balance').textContent = format(r.paid-r.refunded);
  } catch { /* Partial input is checked on submit. */ }
}
for (const id of amounts) el(id).inputMode = 'decimal';
const shop=storeLookup(el('shopLookup'),(ref,paid,refunded)=>{
 if(el('order').value!==ref||el('order').readOnly)return;
 el('paid').value=paid;
 el('refunded').value=refunded;
 el('identity').checked=el('supervisor').checked=false;
 el('intent').value='unknown';
 invalidate();
});
const incoming = new URLSearchParams(location.hash.slice(1));
if (validOrder(incoming.get('order')||'')) {
  el('order').value=incoming.get('order');
  shop.find(el('order').value);
  el('requested').value=incoming.get('amount')||'';
  history.replaceState(null,'',location.pathname);
}
form.oninput = ({target:{id}}) => {
  if (id==='method'||id==='threshold'||id==='identity'||orderFields.includes(id) || id==='requested' || id==='intent') el('supervisor').checked = false;
  if (id==='order') {
    el('method').selectedIndex=0;
    shop.find(el('order').value,750);
    el('identity').checked = false;
    for (const field of ['paid','refunded','requested']) el(field).value='';
  }
  if (id==='requested'||id==='order') el('intent').value='unknown';
  invalidate();
};
form.onreset = () => {
  shop.reset();
  for (const id of orderFields) el(id).readOnly=false;
  queueMicrotask(invalidate);
};
function reply() {
  const r=current;
  const prefix=r.identity ? r.order+' · '+format(r.requested)+' — ' : '';
  el('reply').textContent=prefix+decide(r)[2+el('locale').selectedIndex];
  el('reply').lang=['en','hi','hi-Latn'][el('locale').selectedIndex];
  el('copy').textContent='Copy reply';
}
el('locale').onchange=reply;
el('copy').onclick=async()=>{
  try { await navigator.clipboard.writeText(el('reply').textContent); el('copy').textContent='Copied'; }
  catch { el('copy').textContent='Select the reply and copy manually'; }
};
form.onsubmit=e=>{
  e.preventDefault();
  invalidate();
  try {
    const r=readOrder(...orderFields.map(id=>el(id).value));
    r.requested=parseAmount(el('requested').value);
    if (!r.requested) throw Error('Requested refund must be positive.');
    r.threshold=parseAmount(el('threshold').value);
    r.identity=el('identity').checked;
    r.supervisor=el('supervisor').checked;
    r.intent=el('intent').value;
    const [decision,reason,,,,style]=decide(r);
    current={...r,decision,method:el('method').value,id:crypto.randomUUID()};
    el('ticketLink').href='/#new?'+new URLSearchParams({order:r.order,amount:(r.requested/100).toFixed(2),outcome:decision});
    el('decision').textContent=decision;
    el('reason').textContent=reason;
    try {
      if (reviews().some(item=>item.order===r.order)) el('reason').textContent+=team.active?' Previous team review. Check for duplicate refunds.':' Previous review on this device. Check for duplicate refunds.';
    } catch { el('reason').textContent+=' Review history unavailable. Check prior refunds manually.'; }
    el('verdict').className='verdict '+(style||'');
    el('empty').hidden=true;
    el('assessment').hidden=false;
    el('save').disabled=false;
    el('save').textContent=team.active?'Save to team history':'Save to history';
    reply();
    el('assessment').scrollIntoView({block:'nearest'});
  } catch (err) { el('problem').textContent=err.message; }
};

function download(name, rows) {
  const url=URL.createObjectURL(new Blob([rows.map(row=>row.join(',')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;
  a.download=name+'.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
const columns=['order_id','paid_inr','refunded_inr'];
el('template').onclick=()=>download('order-template',[columns]);
el('import').onclick=()=>{
  el('importError').textContent='';
  el('importDialog').showModal();
};
el('close').onclick=()=>el('importDialog').close();
el('csv').onchange=async e=>{
  const file=e.target.files[0];
  if (!file) return;
  e.target.value='';
  try {
    if (file.size>1000000) throw Error('Choose a file under 1 MB.');
    const lines=(await file.text()).trim().split(/\r?\n/);
    const fields=line=>line.split(',').map(s=>s.trim().replace(/^"([^"]*)"$/,'$1'));
    if (fields(lines.shift()).join(',')!==columns.join(',')) throw Error('Use the CSV template headers in order.');
    if (!lines.length || lines.length>5000) throw Error('Include between 1 and 5,000 orders.');
    const orders=new Map();
    for (const [i,line] of lines.entries()) {
      try {
        const row=fields(line);
        if (row.length!==3) throw Error('Expected three columns.');
        const r=readOrder(...row);
        if (orders.has(r.order)) throw Error('Duplicate order ID.');
        orders.set(r.order,r);
      } catch (err) { throw Error('Row '+(i+2)+' — '+err.message); }
    }
    imported=orders;
    form.reset();
    el('orders').replaceChildren(new Option('Manual entry · '+orders.size+' orders available',''),...[...orders.keys()].map(id=>new Option(id,id)));
    el('picker').hidden=false;
    el('importDialog').close();
    el('orders').focus();
  } catch (err) { el('importError').textContent=err.message; }
};
el('orders').onchange=e=>{
  const order=e.target.value;
  const threshold=el('threshold').value;
  form.reset();
  el('threshold').value=threshold;
  if (!order) return;
  el('orders').value=order;
  const r=imported.get(order);
  for (const id of orderFields) {
    el(id).value=id==='order'?order:(r[id]/100).toFixed(2);
    el(id).readOnly=true;
  }
};
el('save').onclick=async()=>{
  if (!current||team.role==='viewer') return;
  if(team.active){
   const entry=current;
   el('save').disabled=true;
   try{
    const outcome=await team.tools('record',entry);
    if(current===entry)el('save').textContent=outcome===entry.decision?'Saved to team history':'Check shared outcome';
   }catch{
    if(current===entry){
     el('save').disabled=false;
     el('save').textContent='Save unconfirmed · Retry';
    }
   }
   await refreshReviews();
   return;
  }
  try {
    const entry={...current,time:new Date().toISOString(),id:crypto.randomUUID()};
    localStorage.setItem(key,JSON.stringify([entry,...reviews()]));
    el('save').disabled=true;
    el('save').textContent='Saved to history';
  } catch { el('save').textContent='Could not save. Check browser storage and retry.'; }
};
function showHistory(active) {
  el('review').hidden=active;
  el('history').hidden=!active;
  el('reviewTab').classList.toggle('active',!active);
  el('historyTab').classList.toggle('active',active);
  if (active){render();refreshReviews();}
}
function render() {
  el('rows').replaceChildren();
  el('export').disabled=true;
  el('none').hidden=true;
  try {
    const all=reviews();
    const matches=all.filter(r=>r.order.toLowerCase().includes(el('search').value.trim().toLowerCase()));
    el('count').textContent=matches.length+' of '+all.length+' reviews';
    el('export').disabled=!all.length;
    el('none').hidden=!!matches.length;
    el('none').textContent=all.length?'No matching orders.':'Save a review to see it here.';
    for (const r of matches) {
      const row=el('rows').insertRow();
      for (const value of [new Date(r.time).toLocaleString(),r.order,r.method||"Unknown",format(r.requested),r.decision+(r.reviewer?" · "+r.reviewer:"")]) row.insertCell().textContent=value;
      const actions=row.insertCell();
      const reopen=document.createElement('button');
      reopen.textContent='Recheck';
      reopen.onclick=()=>{
        form.reset();
        el('order').value=r.order;
        shop.find(r.order);
        el('method').value=r.method||'Unknown';
        for (const id of amounts) el(id).value=(r[id]/100).toFixed(2);
        showHistory(false);
        el('refunded').focus();
      };
      const remove=document.createElement('button');
      remove.textContent='Delete';
      remove.onclick=()=>{
        if (!confirm('Delete this saved review for '+r.order+'?')) return;
        try { localStorage.setItem(key,JSON.stringify(reviews().filter(item=>item.id!==r.id))); render(); }
        catch { alert('Could not delete this review.'); }
      };
      actions.append(reopen);
      if(!team.active)actions.append(remove);
    }
  } catch { el('count').textContent=team.active?'Waiting for shared history…':'History unavailable. Check browser storage.'; }
}
el('reviewTab').onclick=()=>showHistory(false);
el('historyTab').onclick=()=>showHistory(true);
el('search').oninput=render;
window.addEventListener('storage',()=>{ if (!el('history').hidden) render(); });
el('export').onclick=()=>{
  const rows=reviews().map(r=>[r.time,r.order,...amounts.map(id=>(r[id]/100).toFixed(2)),r.intent,r.identity,r.supervisor,r.decision,r.method||'Unknown',r.reviewer||'']);
  download('refund-reviews',[['reviewed_utc',...columns,'requested_inr','limit_inr','confirmed','verified','approved','outcome','payment_method','reviewer'],...rows]);
};

if (location.hash==='#import') el('import').click();
if (location.hash==='#history') showHistory(true);

if(team.active&&team.role!=='viewer'){
 el('shopCheck').hidden=false;
 el('checkShop').onclick=async()=>{
  const button=el('checkShop'),status=el('shopStatus');
  button.disabled=true;
  status.textContent='Checking Shopify order access…';
  el('subscribeShop').hidden=true;
  try{
   const data=await team.checkShop();
   el('subscribeShop').hidden=!(data.status==='connected'&&data.dev&&team.role==='supervisor');
   if(data.status==='connected'){
    status.textContent=(data.dev?'Development store connected. ':'Store connected. ')+
     (!data.hasOrders?'No accessible orders yet. Order access is unconfirmed.':
       data.sample?'Enter '+data.sample+' below to inspect the test payment.':'Order access confirmed.');
   }else status.textContent=({
    disconnected:'Check the store domain, client ID and client secret in Supabase.',
    ...shopAccessMessages
   })[data.status]||'Unable to verify order access.';
  }catch(e){
   status.textContent=e.status===403?'Agent or supervisor access required.':'Connection unconfirmed. Check sign-in and retry.';
  }finally{button.disabled=false;}
 };
}

if(team.active&&team.role!=='viewer'){
 el('subscribeShop').onclick=async()=>{
  if(!confirm('Subscribe this development store to order updates? Shopify will send order IDs and update times to AEGIS. Only a refresh signal is stored.'))return;
  el('subscribeShop').disabled=true;
  try{
   const data=await team.subscribeShop();
   el('shopStatus').textContent=data.status==='subscribed'?'Order update subscription confirmed.':'Subscription not confirmed. Use Refresh for current data.';
  }catch{el('shopStatus').textContent='Could not verify subscription. Retry or use Refresh.';}
  finally{el('subscribeShop').disabled=false;}
 };
 let previous,checking=false;
 async function signal(){
  if(document.hidden||checking||el('shopLookup').hidden)return;
  checking=true;
  try{
   const [row]=await team.shopSignal();
   const ref=el('order').value;
   if(row&&row.revision!==previous&&!el('shopLookup').hidden&&validOrder(ref)){
    if(previous){
     invalidate();
     el('shopStatus').textContent='Shopify activity detected. Recheck payment totals before using manual values.';
     shop.find(ref);
    }
    previous=row.revision;
   }
  }catch{el('shopStatus').textContent='Automatic updates unavailable. Refresh the order to check totals.';}
  finally{checking=false;}
 }
 setInterval(signal,15000);
 document.addEventListener('visibilitychange',signal);
}

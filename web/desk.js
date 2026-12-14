'use strict';
const el = id => document.getElementById(id);
const form = el('caseForm');
const amounts = ['paid','refunded','requested','threshold'];
const orderFields = ['order','paid','refunded'];
const key = 'aegis.reviews.v1';
const money = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
const format = paise => money.format(paise / 100);
const validOrder = id => /^[A-Za-z0-9][A-Za-z0-9_./-]{0,63}$/.test(id);
let current = null;
let imported = new Map();

function parseAmount(value) {
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(value)) throw Error('Use up to 10 digits and two decimal places, without commas or currency symbols.');
  const [whole, fraction=''] = value.split('.');
  return Number(whole)*100 + Number(fraction.padEnd(2,'0'));
}

function readOrder(order,paid,refunded) {
  if (!validOrder(order)) throw Error('Use an order ID beginning with a letter or digit.');
  paid = parseAmount(paid);
  refunded = parseAmount(refunded);
  if (!paid || refunded > paid) throw Error('Enter a positive payment and check the amount already refunded.');
  return {order,paid,refunded};
}

function decide(r) {
  if (r.intent === 'no') return ['Withdrawn','Customer withdrew the request. Do not issue a refund.',
    'We understand that you have withdrawn the refund request.', 'आपने रिफ़ंड अनुरोध वापस ले लिया है।', 'Aapne refund request wapas le li hai.'];
  if (r.intent !== 'yes') return ['Confirm request','Confirm the order and requested amount with the customer.',
    'Please confirm that you want to request this refund.', 'कृपया पुष्टि करें कि आप यह रिफ़ंड चाहते हैं।', 'Please confirm karein ki aap yeh refund chahte hain.','CLARIFY'];
  if (!r.identity) return ['Verify identity','Follow your secure customer verification process before sharing account details.',
    'Please complete identity verification through our official support channel.', 'कृपया हमारे आधिकारिक सहायता चैनल पर अपनी पहचान सत्यापित करें।', 'Please official support channel par identity verify karein.','VERIFY'];
  if (r.requested > r.paid-r.refunded) return ['Over balance','Check previous refunds and reconcile the order. Do not issue this amount.',
    'This amount exceeds the remaining refundable balance. Please check your request.', 'यह राशि उपलब्ध रिफ़ंड से अधिक है। कृपया अनुरोध जाँचें।', 'Yeh amount remaining refundable balance se zyada hai. Please request check karein.'];
  if (r.requested > r.threshold && !r.supervisor) return ['Needs approval','The refund exceeds the approval limit. Obtain supervisor approval for this exact amount.',
    'Your request needs supervisor approval before it can proceed.', 'आपके अनुरोध के लिए पर्यवेक्षक की मंज़ूरी ज़रूरी है।', 'Aapki request ke liye supervisor approval zaroori hai.'];
  return ['Eligible for review','These checks passed. Confirm your full return policy and latest payment records before processing manually.',
    'Your request passed our initial checks. The refund still requires final review.', 'प्रारंभिक जाँच पूरी हुई। रिफ़ंड की अंतिम समीक्षा बाकी है।', 'Initial checks pass ho gaye hain. Refund ka final review abhi baaki hai.','EXECUTE'];
}

function reviews() {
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
const incoming = new URLSearchParams(location.hash.slice(1));
if (validOrder(incoming.get('order')||'')) {
  el('order').value=incoming.get('order');
  el('requested').value=incoming.get('amount')||'';
  history.replaceState(null,'',location.pathname);
}
form.oninput = ({target:{id}}) => {
  if (orderFields.includes(id) || id==='requested' || id==='intent') el('supervisor').checked = false;
  if (id==='order') {
    el('identity').checked = false;
    for (const field of ['paid','refunded','requested']) el(field).value='';
  }
  if (id==='requested'||id==='order') el('intent').value='unknown';
  invalidate();
};
form.onreset = () => {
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
    current={...r,decision};
    el('ticketLink').href='/#new?'+new URLSearchParams({order:r.order,amount:(r.requested/100).toFixed(2),outcome:decision});
    el('decision').textContent=decision;
    el('reason').textContent=reason;
    try {
      if (reviews().some(item=>item.order===r.order)) el('reason').textContent+=' Previous review on this device. Check for duplicate refunds.';
    } catch { el('reason').textContent+=' Local history unavailable.'; }
    el('verdict').className='verdict '+(style||'');
    el('empty').hidden=true;
    el('assessment').hidden=false;
    el('save').disabled=false;
    el('save').textContent='Save to history';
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
el('save').onclick=()=>{
  if (!current) return;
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
  if (active) render();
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
      for (const value of [new Date(r.time).toLocaleString(),r.order,format(r.requested),r.decision]) row.insertCell().textContent=value;
      const actions=row.insertCell();
      const reopen=document.createElement('button');
      reopen.textContent='Recheck';
      reopen.onclick=()=>{
        form.reset();
        el('order').value=r.order;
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
      actions.append(reopen,remove);
    }
  } catch { el('count').textContent='History unavailable. Check browser storage.'; }
}
el('reviewTab').onclick=()=>showHistory(false);
el('historyTab').onclick=()=>showHistory(true);
el('search').oninput=render;
window.addEventListener('storage',()=>{ if (!el('history').hidden) render(); });
el('export').onclick=()=>{
  const rows=reviews().map(r=>[r.time,r.order,...amounts.map(id=>(r[id]/100).toFixed(2)),r.intent,r.identity,r.supervisor,r.decision]);
  download('refund-reviews',[['reviewed_utc',...columns,'requested_inr','limit_inr','confirmed','verified','approved','outcome'],...rows]);
};

if (location.hash==='#import') el('import').click();
if (location.hash==='#history') showHistory(true);

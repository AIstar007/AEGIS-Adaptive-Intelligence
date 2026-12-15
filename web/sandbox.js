'use strict';
function openSandbox(reference,refresh){
 const dialog=document.getElementById('shopSandbox'),body=document.getElementById('sandboxBody');
 const fmt=n=>(n/100).toLocaleString('en-IN',{style:'currency',currency:'INR'});
 const date=t=>new Date(t).toLocaleString();
 document.getElementById('sandboxTitle').textContent='Test refund · #'+reference;
 document.getElementById('sandboxClose').onclick=()=>dialog.close();
 let closed=false;
 dialog.onclose=()=>{closed=true;refresh();};
 dialog.showModal();
 function add(tag,text,parent=body){
  const item=document.createElement(tag);item.textContent=text;parent.append(item);return item;
 }
 function button(text,fn,primary=false){
  const b=add('button',text);b.type='button';b.className=primary?'primary':'link';b.onclick=fn;
 }
 async function run(action='inspect',params={}){
  body.replaceChildren();
  add('p',action==='approve'?'Submitting to Shopify…':'Checking the test payment…');
  let data;
  try{data=await team.sandbox(reference,action,params);}catch{}
  if(closed)return;
  body.replaceChildren();
  button('Refresh status',()=>run());
  if(data?.status!=='sandbox'){
   add('p',data?.status==='blocked'?'Requires a Shopify test order in a development store.':
    'Could not confirm the action. Refresh and check the history before retrying.');return;
  }
  const {history,paid,refunded,eligible,write,gateway,notice}=data;
  const pending=history.find(r=>['requested','processing'].includes(r.state));
  if(notice)add('p',notice);
  const totals=add('section','');
  add('strong',gateway,totals);
  if(Number.isSafeInteger(paid)&&Number.isSafeInteger(refunded)){
   add('p','Paid '+fmt(paid)+' · Refunded '+fmt(refunded),totals);
   add('strong','Remaining '+fmt(paid-refunded),totals);
  }
  if(!write)add('p','To submit, release a Shopify app version with write_orders and approve the update on your development store.');
  if(!eligible)add('p','Requires one successful INR test payment through Bogus Gateway, a remaining balance and an uncancelled order.');
  if(pending?.state==='processing'){
   add('p','Awaiting confirmation from Shopify. Refresh to reconcile. Further requests are locked.');
  }else if(pending){
   add('h3','Requested · '+fmt(pending.amount));
   if(!pending.current)add('p','The payment changed. Reject this request and review the new balance.');
   if(team.role==='supervisor'){
    if(write&&eligible&&pending.current)button('Approve & refund '+fmt(pending.amount)+' in Shopify test mode',()=>run('approve',{id:pending.id}),true);
    button('Reject request',()=>run('reject',{id:pending.id}));
   }else add('p','Waiting for a supervisor to review this request.');
  }else if(eligible&&!notice){
   const label=add('label','Test refund amount (₹)');
   const amount=add('input','',label);
   amount.inputMode='decimal';amount.placeholder='0.00';
   button('Request test refund',()=>{
    const value=amount.value.trim();
    const n=Math.round(Number(value)*100);
    if(!/^\d{1,10}(\.\d{1,2})?$/.test(value)||n<1||n>paid-refunded){
     amount.setCustomValidity('Enter ₹0.01 to '+fmt(paid-refunded));amount.reportValidity();return;
    }
    run('request',{amount:n});
   },true);
   amount.oninput=()=>amount.setCustomValidity('');
  }
  add('h3','Refund history');
  if(!history.length)add('p','No test refund requests for this order.');
  for(const r of history){
   const card=add('section','');
   add('strong',fmt(r.amount)+' · '+r.state,card);
   add('p','Requested by '+r.requester+' · '+date(r.created),card);
   if(r.reviewed)add('p',(r.state==='rejected'?'Rejected':'Approved')+' by '+r.supervisor+' · '+date(r.reviewed),card);
   if(r.finished)add('p',(r.receipt?'Shopify refund #'+r.receipt:'Failed')+' · '+date(r.finished),card);
  }
 }
 run();
}

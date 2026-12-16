'use strict';

const assistant=(()=>{
 // Short subject classifier. Fit a TF-IDF nearest-neighbour index entirely on-device.
 const examples={
  'Duplicate charge':['charged twice','duplicate payment','double charge','double debit','paid twice','deducted twice','do baar paise kate','दो बार पैसे कटे'],
  'Refund':['refund request','money back','reimbursement','issue a refund','refund status','partial refund','paisa wapas','paise wapas chahiye','रिफंड चाहिए','पैसे वापस'],
  'Delivery':['late delivery','order not received','parcel not received','shipment delayed','lost package','missing item','tracking number','not delivered','order nahi mila','ऑर्डर नहीं मिला'],
  'Return':['return item','exchange product','wrong size','damaged item','broken product','defective goods','replacement please','samaan kharab','सामान खराब'],
  'Cancellation':['cancel order','stop shipment','order cancelled','cancellation request','cancel karo','ऑर्डर रद्द'],
  'Payment':['payment failed','payment pending','UPI issue','card declined','bank transfer','payment deducted','transaction failure','भुगतान विफल'],
  'Account':['login problem','account locked','forgot password','sign in','reset password','verification failed','OTP issue','लॉगिन समस्या']
 };
 const advice={
  'Duplicate charge':'Compare transaction references and captured payments. Check prior reversals before considering a refund.',
  Withdrawal:'Pause any refund action. Confirm the latest customer intent and check whether any payment is already in progress.',
  Refund:'Confirm the request, verify identity and check remaining balance and approval limits.',
  Delivery:'Check tracking, delivery evidence and the promised delivery date before offering a remedy.',
  Return:'Verify the item, return window and inspection status before deciding on a replacement or refund.',
  Cancellation:'Confirm whether the order has shipped and check the cancellation policy.',
  Payment:'Reconcile the transaction with the payment provider before retrying or refunding.',
  Account:'Use the secure account recovery process. Never request a password or one-time code.',
  Other:'Clarify the request and verify the corresponding order before taking action.'
 };
 const words=s=>s.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)||[];
 function features(s){
  const out=new Set();
  for(const w of words(s)){
   if(['a','the','is','my','for','i','to','me','please','order','request','issue','problem','status','item','product'].includes(w))continue;
   out.add(w);
   const v='^'+w+'$';
   for(let i=0;i<v.length-2;i++)out.add('#'+v.slice(i,i+3));
  }
  return [...out];
 }
 const docs=Object.entries(examples).flatMap(([topic,items])=>items.map(s=>({topic,terms:features(s)})));
 const df=new Map();
 for(const d of docs)for(const term of d.terms)df.set(term,(df.get(term)||0)+1);
 function vector(terms){
  const v=new Map(terms.filter(k=>df.has(k)).map(k=>[k,(k.startsWith('#')?1:2)*Math.log(1+docs.length/df.get(k))]));
  const norm=Math.hypot(...v.values())||1;
  for(const [k,n] of v)v.set(k,n/norm);
  return v;
 }
 for(const d of docs)d.v=vector(d.terms);
 function classify(subject){
  // Intent and financial safeguards take precedence over fuzzy similarity.
  if(/\b(?:do not|don['’]?t|no(?! refunds? (?:received|yet|credited))|stop|cancel|withdraw|not a|never wanted)\b.{0,24}\brefund|refund.{0,14}(?:withdraw|cancel|nahin?(?! mila)|नहीं(?! मिला))|रिफ़?ंड.{0,12}नहीं(?! मिला)/i.test(subject))return 'Withdrawal';
  if(/\brefunds?\b|रिफ़?ंड/i.test(subject)&&!/twice|double|duplicate charge/i.test(subject))return 'Refund';
  const terms=features(subject),v=vector(terms);
  let topic='Other',best=.32;
  for(const d of docs){
   const overlap=d.terms.filter(k=>v.has(k));
   if(!overlap.some(k=>!k.startsWith('#'))&&overlap.length<Math.max(4,d.terms.length*.55))continue;
   if(d.topic==='Duplicate charge'&&!/charge|pay|debit|deduct|twice|baar|बार/i.test(subject))continue;
   const score=overlap.reduce((a,k)=>a+v.get(k)*d.v.get(k),0);
   if(score>best){best=score;topic=d.topic;}
  }
  return topic;
 }
 const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n);
 const reply={
  Withdrawal:['Please confirm whether you want to withdraw your refund request so we can check its current status.','कृपया पुष्टि करें कि क्या आप रिफ़ंड अनुरोध वापस लेना चाहते हैं ताकि हम उसकी स्थिति जाँच सकें।','Please confirm karein ki kya aap refund request wapas lena chahte hain, taaki hum status check kar sakein.'],
  Refund:['Thanks for reaching out. Please confirm the order reference and refund amount through our support channel so we can review the request.','कृपया सहायता चैनल पर ऑर्डर नंबर और रिफ़ंड राशि की पुष्टि करें ताकि हम अनुरोध की जाँच कर सकें।','Please support channel par order ID aur refund amount confirm karein taaki hum request check kar sakein.'],
  Delivery:['Sorry about the delivery issue. Please confirm the order reference so we can check the shipment.','डिलीवरी में परेशानी के लिए खेद है। कृपया ऑर्डर नंबर की पुष्टि करें ताकि हम स्थिति जाँच सकें।','Delivery issue ke liye sorry. Please order ID confirm karein taaki hum shipment check kar sakein.'],
  Return:['Please confirm the order reference and which item you would like us to review.','कृपया ऑर्डर नंबर और संबंधित सामान की पुष्टि करें।','Please order ID aur item confirm karein.'],
  Cancellation:['Please confirm which order you would like to cancel so we can check whether cancellation is still possible.','कृपया उस ऑर्डर की पुष्टि करें जिसे आप रद्द करना चाहते हैं। हम जाँचेंगे कि क्या इसे रद्द किया जा सकता है।','Please order ID confirm karein taaki hum cancellation check kar sakein.'],
  Payment:['Please share the transaction reference through our secure support channel. Never share a PIN, password or one-time code.','कृपया सुरक्षित सहायता चैनल पर लेनदेन का संदर्भ नंबर भेजें। पिन, पासवर्ड या ओटीपी साझा न करें।','Please secure support channel par transaction reference bhejein. PIN, password ya OTP share na karein.'],
  Other:['Thanks for contacting support. Please describe what happened so we can help. Do not send passwords or one-time codes.','सहायता के लिए धन्यवाद। कृपया अपनी समस्या बताएं। पासवर्ड या ओटीपी न भेजें।','Support se contact karne ke liye thanks. Please issue batayein. Password ya OTP share na karein.'],
  Closed:['This support ticket is marked resolved. Please contact support if you still need help.','यह सहायता टिकट हल के रूप में दर्ज है। और मदद के लिए हमसे संपर्क करें।','Yeh support ticket resolved mark hai. Agar aur help chahiye toh contact karein.']
 };
 reply.Account=reply.Other;
 reply['Duplicate charge']=reply.Payment;

 function find(query,rows){
  let q=query.toLowerCase().trim().replace(/[?]/g,'');
  const tests=[],filters=[];
  function take(re,label,test){
   if(!re.test(q))return;
   filters.push(label);tests.push(test);q=q.replace(re,' ');
  }
  const exactOrder=rows.find(t=>t.order.toLowerCase()===q);
  if(exactOrder)return {found:rows.filter(t=>t.order.toLowerCase()===q).sort(triage),filters:[q]};
  const workload=/\b(who|workload|busiest)\b/.test(q);
  const next=/\b(next|first)\b/.test(q)&&!q.includes('hour');
  if(workload||next){
   q=q.replace(/who has the most (active )?(work|tickets)|what should i work on (next|first)|workload|busiest|next ticket/g,' ');
   filters.push('Active');tests.push(active);
  }
  const ref=q.match(/\brf[- ]?0*(\d+)\b/);
  if(ref)take(/\brf[- ]?\d+\b/,number(+ref[1]),t=>t.id===+ref[1]);
  const amount=q.match(/(over|above|under|below|at least|more than|less than|>=|<=|>|<)\s*(?:₹|inr|rs\.?)?\s*([\d,]+(?:\.\d+)?)/);
  if(amount){
   const n=Number(amount[2].replaceAll(',',''));
   filters.push(amount[0]);q=q.replace(amount[0],' ');
   tests.push(t=>!!t.amount&&(['above','over','more than','>'].includes(amount[1])?+t.amount>n:
    ['at least','>='].includes(amount[1])?+t.amount>=n:amount[1]==='<='?+t.amount<=n:+t.amount<n));
  }
  const hours=q.match(/(?:due )?(?:in |within )?(?:the )?next (\d+) hours?/);
  if(hours){
   const now=Date.now();
   tests.push(t=>active(t)&&t.due>=now&&t.due<=now+Number(hours[1])*3600000);
   filters.push(hours[0]);q=q.replace(hours[0],' ');
  }
  take(/\b(overdue|past due|late)\b/,'Overdue',late);
  take(/\b(due soon|at risk)\b/,'Due within 4h',t=>riskOf(t)==='Due soon');
  take(/\b(due )?today\b/,'Due today',t=>active(t)&&day(t.due)===day(Date.now()));
  take(/\b(unassigned|without an owner)\b/,'Unassigned',t=>!t.owner);
  take(/\b(active|unresolved)\b/,'Active',active);
  take(/\b(closed|resolved)\b/,'Resolved',t=>!active(t));
  for(const s of stages.slice(0,3))take(new RegExp('\\b'+s.toLowerCase()+'\\b'),s,t=>t.stage===s);
  for(const p of priorities)take(new RegExp('\\b'+p.toLowerCase()+'(?:[- ]priority)?\\b'),p,t=>t.priority===p);
  q=q.replace(/\b(show|me|all|list|find|the|which|are|what|my|how|many|tickets?|cases?|please|with|for|by|owner|orders|order|a|an|please|can|you|give|summary|of|this|customer|response|owned|assigned|to|and|in|priority|summari[sz]e|draft|reply|about)\b/g,' ');
  const terms=words(q).map(w=>w.replace(/^(refund|return|payment|cancellation)s$/,'$1'));
  const found=rows.filter(t=>{
   if(!tests.every(test=>test(t)))return false;
   if(!terms.length)return true;
   const hay=[t.subject,t.order,t.owner,classify(t.subject),...t.events.map(e=>e.note)].join(' ').toLowerCase();
   return terms.every(w=>hay.includes(w));
  }).sort(triage);
  if(terms.length)filters.push(terms.join(' '));
  return {found,filters,workload,next};
 }
 let selected=null,limit=12,decision=null,version=0,modelReady=false;
 const get=id=>document.getElementById(id);
 function search(){
  if(!get('helper').open||selected)return;
  const {found,filters,workload,next}=find(get('question').value,tickets);
  const groups=new Map();
  for(const t of found)groups.set(owner(t),(groups.get(owner(t))||0)+1);
  const top=[...groups].sort((a,b)=>b[1]-a[1]);
  const blocked=team.active&&!synced;
  get('answer').textContent=blocked?'Shared queue unavailable':!found.length?'No matching tickets':
    workload?top.filter(row=>row[1]===top[0][1]).map(row=>row[0]).join(', ')+' · '+top[0][1]+' active each':
    next?'Next up · '+number(found[0].id):found.length+' ticket'+(found.length===1?'':'s')+' · '+found.filter(late).length+' overdue';
  get('interpretation').textContent=blocked?'Reconnect to search team tickets.':!tickets.length?'Create a ticket to get started.':(filters.join(' · ')||'All tickets')+' · Sorted by urgency and deadline';
  get('matches').innerHTML=found.slice(0,limit).map(t=>'<button data-match="'+t.id+'"><span>'+number(t.id)+' · '+esc(classify(t.subject))+'</span><strong>'+esc(t.subject)+'</strong><span>'+esc(owner(t))+' · '+esc(t.stage)+' · '+countdown(t)+'</span></button>').join('');
  get('moreMatches').hidden=found.length<=limit;
 }
 let contextId=0,waiting=false,withdrawn=false;
 const shop=storeLookup(get('shopLookup'),(ref,paid,refunded)=>{
  if(!selected||selected.order!==ref)return;
  const f=get('policyForm').elements;
  f.paid.value=paid;f.refunded.value=refunded;
  f.identity.checked=f.supervisor.checked=false;
  f.intent.value='unknown';
  f.paid.dispatchEvent(new Event('input',{bubbles:true}));
  get('policyPanel').open=true;
 });
 function clearContext(){
  contextId++;
  shop.reset();
  get('intel').replaceChildren();
  get('intel').hidden=true;
  waiting=withdrawn=false;
 }
 async function context(t){
  clearContext();
  const box=get('intel'),id=contextId;
  intelligence.render(box,t,tickets,open,!get('editor').open);
  shop.find(t.order);
  if(!team.active||!t.last_sender)return;
  waiting=true;
  const label=document.createElement('p');
  label.textContent='Reading customer messages…';
  box.prepend(label);box.hidden=false;
  try{
   const messages=await team.conversation('thread',{target:t.id});
   if(contextId!==id)return;
   const last=messages.findLast(m=>m.sender==='Customer');
   if(!last)throw Error('No customer message');
   const latest=classify(last.body);
   withdrawn=latest==='Withdrawal'||/\b(?:cancel|withdraw|stop|do not|don.t|no longer)\b.{0,40}\b(?:it|request|proceed|money back)\b/i.test(last.body);
   const topic=withdrawn?'Withdrawal':latest==='Other'?classify(t.subject):latest;
   intelligence.thread(box,messages,topic,advice[topic]);
   label.remove();waiting=false;
   if(!withdrawn&&modelReady&&get('draftLang').selectedIndex===0&&classify(t.subject)!=='Withdrawal')get('rewrite').hidden=false;
   if(withdrawn){
    const tip=get('caseSnapshot').querySelector('.tip');
    tip.textContent='Latest message · '+advice.Withdrawal;
    if(tickets.some(x=>x.id!==t.id&&x.order===t.order))tip.textContent+=' Check other tickets on this order.';
    get('recommendation').hidden=false;
    get('recommendation').textContent='Possible withdrawal in the latest message. Pause and confirm with the customer.';
    draft();
   }
  }catch{
   if(contextId===id)label.textContent='Conversation unavailable. Reopen the assistant to retry before checking eligibility.';
  }
 }
 function topicForDraft(t){
  return classify(t.subject)==='Duplicate charge'&&tickets.some(x=>x.id!==t.id&&x.order.toLowerCase()===t.order.toLowerCase());
 }
 function draft(){
  if(!selected)return;
  version++;
  const lang=get('draftLang').selectedIndex;
  const base=decision?decision[lang+2]:reply[withdrawn?'Withdrawal':active(selected)?classify(selected.subject):'Closed'][lang];
  const duplicate=topicForDraft(selected);
  get('draft').value=!decision&&!withdrawn&&lang===0&&active(selected)&&duplicate?
   'Thanks for flagging this. We’ll check the payment records and related requests for this order before taking any action. Please don’t share card details or one-time codes.':base;
  get('copyReply').textContent='Copy reply';
  get('rewrite').hidden=withdrawn||waiting||!modelReady||lang!==0||!!decision||classify(selected.subject)==='Withdrawal';
  get('draftInfo').textContent='Editable template · Check details before sharing.'+(modelReady?'':' Browser AI unavailable.');
 }
 function inspect(t){
  selected=t;decision=null;
  get('findPanel').hidden=true;
  get('insight').hidden=false;
  get('backResults').hidden=get('editor').open;
  get('editCase').hidden=get('editor').open;
  const topic=classify(t.subject);
  const duplicates=tickets.filter(x=>x.id!==t.id&&x.order.toLowerCase()===t.order.toLowerCase());
  const flags=[topic==='Withdrawal'?'Possible withdrawal':null,duplicates.length?'Overlapping requests':null,
   topic==='Duplicate charge'?'Reconcile captures':null,!t.amount&&topic==='Refund'?'Missing amount':null,
   late(t)?'SLA breached':null].filter(Boolean);
  const recent=[...t.events].reverse().find(e=>e.note);
  const lines=[
   owner(t)+' · '+t.stage+' · '+t.priority+' priority',
   'Order '+t.order+(t.amount?' · Requested '+money(+t.amount):' · Amount unknown'),
   countdown(t)+' · Due '+fmt(t.due),
   ...(flags.length?['Review flags · '+flags.join(' · ')]:[]),
   t.events.length+' updates · Latest '+fmt(t.updated)
  ];
  const action=topic==='Withdrawal'?advice.Withdrawal:!active(t)?'Confirm the recorded resolution before reopening. A closed ticket does not prove a refund was paid.':advice[topic];
  const warning=duplicates.length?'Also on this order — '+duplicates.map(x=>number(x.id)).join(', ')+'. Reconcile previous refunds first.':'';
  get('caseSnapshot').innerHTML='<small>'+number(t.id)+' · Suggested topic · '+esc(topic)+'</small><h3>'+esc(t.subject)+'</h3>'+
    lines.map(l=>'<div>'+esc(l)+'</div>').join('')+(recent?'<p><b>Latest internal comment</b><br>'+esc(recent.note.slice(0,320))+'</p>':'')+
    '<p class="tip"><b>Suggested next step</b><br>'+esc(action)+(warning?'<br>'+esc(warning):'')+'</p>';
  get('copySummary').textContent='Copy internal summary';
  get('policyForm').reset();
  get('policyForm').elements.intent.value='unknown';
  get('policyForm').elements.requested.value=t.amount;
  get('policyPanel').open=false;
  get('recommendation').hidden=true;
  context(t);
  get('helper').scrollTop=0;
  draft();
 }
 function open(id){
  menu(false);
  const t=tickets.find(x=>x.id===id);
  if(!get('helper').open)get('helper').showModal();
  if(t)return inspect(t);
  clearContext();selected=null;
  limit=12;
  get('insight').hidden=true;
  get('findPanel').hidden=false;
  search();get('question').focus();
 }
 async function copy(source,button){
  try{await navigator.clipboard.writeText(source);get(button).textContent='Copied';}
  catch{get(button).textContent='Select and copy manually';}
 }
 function init(){
  const dialog=get('helper');
  get('ask').onclick=()=>open();
  get('helperClose').onclick=()=>dialog.close();
  dialog.onclose=()=>{clearContext();version++;selected=null;get('question').value='';get('draft').value='';get('caseSnapshot').replaceChildren();get('matches').replaceChildren();get('policyForm').reset();};
  get('askForm').onsubmit=e=>{
   e.preventDefault();limit=12;search();
   const matches=get('matches').children;
   if(matches.length===1&&/summar|draft|reply|recommend/i.test(get('question').value))matches[0].click();
  };
  get('question').oninput=()=>{limit=12;search();};
  get('prompts').onclick=e=>{if(e.target.matches('button')){get('question').value=e.target.textContent;limit=12;search();}};
  get('allIssues').onclick=()=>{get('question').value='';open();};
  get('moreMatches').onclick=()=>{limit+=12;search();};
  get('matches').onclick=e=>{
   const b=e.target.closest('button');
   if(b)open(+b.dataset.match);
  };
  get('backResults').onclick=()=>open();
  get('editCase').onclick=()=>{const t=selected;dialog.close();edit(t);};
  get('copySummary').onclick=()=>copy(get('caseSnapshot').innerText,'copySummary');
  get('copyReply').onclick=()=>copy(get('draft').value,'copyReply');
  get('draftLang').onchange=get('restore').onclick=draft;
  get('draft').oninput=()=>{version++;get('copyReply').textContent='Copy reply';};
  const form=get('policyForm');
  if(team.active&&team.role!=='supervisor')form.elements.supervisor.disabled=true;
  form.oninput=e=>{
   if(['requested','intent','paid','refunded','identity','limit'].includes(e.target.name))form.elements.supervisor.checked=false;
   if(e.target.name==='requested')form.elements.intent.value='unknown';
   get('recommendation').hidden=true;
   if(decision){decision=null;draft();}
  };
  form.onsubmit=e=>{
   e.preventDefault();
   const f=form.elements,box=get('recommendation');
   box.hidden=false;
   try{
    if(waiting)throw Error('Check the latest messages before assessing eligibility.');
    if((withdrawn||classify(selected.subject)==='Withdrawal')&&f.intent.value!=='no')throw Error('Possible withdrawal. Confirm the latest request and update the ticket before proceeding.');
    const r=readOrder(selected.order,f.paid.value,f.refunded.value);
    const requested=parseAmount(f.requested.value);
    if(!requested)throw Error('Request must be positive.');
    decision=decide({...r,requested,threshold:parseAmount(f.limit.value),intent:f.intent.value,identity:f.identity.checked,supervisor:f.supervisor.checked});
    box.textContent=decision[0]+' · '+decision[1]+' Remaining balance '+money((r.paid-r.refunded)/100)+'.';
    draft();
   }catch(error){decision=null;box.textContent=error.message;draft();}
  };
  if(window.LanguageModel?.availability){
   LanguageModel.availability().then(state=>{
    modelReady=state==='available';
    if(selected&&!withdrawn&&!waiting&&modelReady&&!decision&&classify(selected.subject)!=='Withdrawal')get('rewrite').hidden=get('draftLang').selectedIndex!==0;
   }).catch(()=>{});
  }
  get('rewrite').onclick=async()=>{
   const token=++version;
   let model;
   get('rewrite').disabled=true;
   get('draftInfo').textContent='Rewriting on this device…';
   try{
    model=await LanguageModel.create();
    if(token!==version)return;
    const text=await model.prompt('Rewrite this English support message warmly in two short sentences. Preserve its meaning. No new facts, dates, guarantees or claims of payment. Return only the message.\n'+get('draft').value);
    if(token===version){
     get('draft').value=text;
     get('draftInfo').textContent='On-device AI draft · Verify every statement before copying.';
     get('copyReply').textContent='Copy reply';
    }
   }catch{if(token===version)get('draftInfo').textContent='Rewrite unavailable. Your original draft is unchanged.';}
   finally{model?.destroy();get('rewrite').disabled=false;}
  };
 }
 function refresh(){
  if(!get('helper').open)return;
  if(!selected)return search();
  const live=tickets.find(t=>t.id===selected.id);
  if(!live||live.updated!==selected.updated||live.events.length!==selected.events.length){
   get('helper').close();
   warn('Ticket changed or became unavailable. Reopen the assistant for the latest details.');
  }
 }
 return {init,open,refresh,classify};
})();

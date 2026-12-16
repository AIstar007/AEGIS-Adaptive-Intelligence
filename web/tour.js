'use strict';
const judging=new URLSearchParams(location.search).get('demo')==='1';
function seedQueue(store){
 const cases=[
 ['Charged twice for the travel mug','', 'Urgent','Open',-2,1878],
 ['Refund request for a duplicate payment','Mira','High','In progress',2,1878],
 ['Order nahi mila','Dev','High','Waiting',3,850],
 ['Stop my refund request','', 'High','Open',1,640],
 ['रिफंड चाहिए','Mira','Normal','In progress',9,720],
 ['Card declined at checkout','Dev','Normal','Waiting',14,0],
 ['Wrong size delivered','Ira','Normal','Open',20,1240],
 ['Forgot password','Ira','Low','Open',23,0],
 ['Missing parcel','Dev','Normal','Resolved',12,540],
 ['UPI payment pending','Mira','Normal','Resolved',18,800],
 ['Refund status','Mira','High','Resolved',12,390],
 ['Damaged item','Dev','High','Resolved',15,250],
 ['Exchange product','Ira','Normal','Resolved',7,0],
 ['Reset password','Ira','Low','Resolved',14,0]
 ];
 const hour=3600000,now=Date.now();
 cases.forEach(([subject,owner,priority,stage,offset,value],i)=>{
  const created=now-hour*[27,5,26,11,32,45,4,1,146,125,100,94,66,39][i];
  const resolved=stage==='Resolved'?created+hour*19:null;
  const events=[{at:created,change:'Created',note:i===0?'Two debit alerts reported. Check both capture references before any refund.':''}];
  if(resolved)events.push({at:resolved,change:'Resolved',closed:true,note:'Customer confirmed resolution.'});
  store.add({subject,order:'DEMO-'+(i<2?101:100+i),amount:value?String(value):'',owner,priority,stage,created,
   updated:resolved||created,resolved,due:resolved?created+24*hour:now+offset*hour,events});
 });
}
function initTour(){
 const box=$('tour');
 if(!judging){
  box.hidden=true;
  $('tryDemo').hidden=team.active||team.locked;
  return;
 }
 $('tryDemo').hidden=true;
 $('accountButton').hidden=true;
 $('localHint').textContent='Sample data';
 $('localHint').disabled=true;
 rail.querySelector('.local').innerHTML='<strong>Judge demo</strong><p>Sample tickets in a separate browser database. Use fictional data only.</p>';
 $('syncState').textContent='Judge demo';
 box.hidden=false;
 $('showCase').onclick=()=>assistant.open(tickets.some(t=>t.id===1)?1:undefined);
 $('resetDemo').onclick=()=>{
  if(!db||!confirm('Restore the sample queue? Changes to demo tickets will be lost.'))return;
  db.close();
  const req=indexedDB.deleteDatabase('aegis-judge');
  req.onsuccess=()=>location.replace('/?demo=1');
  req.onblocked=()=>warn('Close other demo tabs and reload.');
 };
}
function initExperiment(){
 const msg=$('requestText');
 $('trySelector').onclick=()=>$('experiment').showModal();
 $('closeExperiment').onclick=()=>$('experiment').close();
 function predict(){
  const {rank,score}=rankRequest(msg.value);
  const unclear=!/older|earlier|newer|later|first|second|puran|naya|nayi|pehle|baad|पुरान|नया|नई|पहले|बाद/i.test(msg.value)||Math.abs(score)<.4||/keep|rakho|रखें|don.t|do not|cancel|नहीं|nahi/i.test(msg.value);
  $('oldOrder').classList.toggle('chosen',!unclear&&!rank);
  $('newOrder').classList.toggle('chosen',!unclear&&!!rank);
  $('modelHint').textContent='Model margin '+score.toFixed(2)+' · '+(unclear?'Low evidence or conflicting instructions':rank?'Newer order':'Older order');
  const limit=Number($('sampleLimit').value);
  $('modelAction').textContent=unclear?'Clarify the order':!$('sampleVerified').checked?'Verify identity':(rank?1878:640)>limit?'Request supervisor approval':'Eligible for human review';
  $('modelDetail').textContent=unclear?'Ask for the exact order number. No order was selected.':
   '₹'+(rank?'1,878':'640')+' requested · ₹'+limit.toLocaleString('en-IN')+' limit · No approval on record';
 }
 for(const button of document.querySelectorAll('[data-utterance]'))button.onclick=()=>{msg.value=button.dataset.utterance;predict();};
 $('experiment').oninput=predict;
 predict();
}

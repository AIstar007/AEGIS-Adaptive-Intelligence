'use strict';
const get=id=>document.getElementById(id),key='aegis.customer.v1';
const notice=text=>get('notice').textContent=text;
if(location.hash)history.replaceState(null,'',location.pathname);
let session,register=false,renewing,revision=0;
try{session=JSON.parse(sessionStorage.getItem(key));}catch{}
function end(reason){
 sessionStorage.removeItem(key);
 location.replace(location.pathname+(reason?'?expired':''));
}
function remember(data){
 if(!data.access_token||!data.refresh_token)throw Error('Invalid session');
 session={token:data.access_token,refresh:data.refresh_token,until:Date.now()+data.expires_in*1000};
 sessionStorage.setItem(key,JSON.stringify(session));
}
async function post(path,body,token){
 const res=await fetch(teamUrl+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
 headers:{apikey:publishable,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
 body:JSON.stringify(body)});
 if(!res.ok)throw Object.assign(Error('Request failed'),{status:res.status});
 return res.status===204?null:res.json();
}
async function rpc(name,body={}){
 if(session.until<Date.now()+60000){
  renewing??=post('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh})
   .then(remember).catch(err=>{if([400,401,403].includes(err.status))end(true);throw err;}).finally(()=>renewing=null);
  await renewing;
 }
 try{return await post('/rest/v1/rpc/aegis_'+name,body,session.token);}
 catch(err){if(err.status===401)end(true);throw err;}
}
function explain(err,fallback){
 notice(({404:'Customer requests are awaiting database setup. Please try again later.',
  429:'Too many attempts. Please wait and try again.',403:'Use a customer account to submit a request. Staff can reply in the team workspace.'})[err.status]||fallback);
}
get('toggle').onclick=()=>{
 register=!register;
 get('heading').textContent=register?'Create a customer account':'Sign in to support';
 get('password').autocomplete=register?'new-password':'current-password';
 get('password').minLength=register?8:1;
 get('enter').textContent=register?'Create account →':'Sign in →';
 get('toggle').textContent=register?'Already registered? Sign in':'Create a customer account';
 notice('');
};
get('auth').onsubmit=async e=>{
 e.preventDefault();
 get('enter').disabled=get('toggle').disabled=true;
 notice('Connecting…');
 try{
  const route=register?'signup?redirect_to='+encodeURIComponent(location.origin+location.pathname):'token?grant_type=password';
  const data=await post('/auth/v1/'+route,{email:get('email').value.trim(),password:get('password').value});
  if(!data.access_token){
   get('toggle').onclick();
   notice('Check your email for a confirmation link. After confirming, return here to sign in. If already registered, sign in now.');
   return;
  }
  remember(data);
  location.replace(location.pathname);
 }catch(err){explain(err,register?'Registration failed. Check the email and use at least 8 characters.':'Check your email, password and email confirmation, then try again.');}
 finally{get('password').value='';get('enter').disabled=get('toggle').disabled=false;}
};
get('exit').onclick=()=>{
 fetch(teamUrl+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:publishable,Authorization:'Bearer '+session.token},keepalive:true}).catch(()=>{});
 end(false);
};
async function refresh(){
 const seq=++revision;
 try{
  const rows=await rpc('mine');
  if(seq!==revision)return;
  const list=get('requests');
  list.replaceChildren(...rows.map(t=>{
   const button=document.createElement('button'),head=document.createElement('b'),detail=document.createElement('span');
   head.textContent='RF-'+String(t.id).padStart(5,'0')+' · '+t.stage;
   detail.textContent=t.reference+' · '+new Date(t.updated).toLocaleString()+(t.sender==='Support'?' · Support replied':'');
   button.append(head,document.createTextNode(t.subject),detail);
   button.onclick=()=>conversation(t,rpc,false,refresh);
   return button;
  }));
  if(!rows.length)list.textContent='No requests yet. Submit one here to start a conversation.';
  get('create').querySelector('button').disabled=false;
  if(get('notice').dataset.offline){notice('');delete get('notice').dataset.offline;}
 }catch(err){
  if(seq!==revision)return;
  get('notice').dataset.offline='true';
  explain(err,'Could not refresh requests. Retrying in 30 seconds.');
  get('requests').textContent='Requests unavailable';
 }
}
get('create').onsubmit=async e=>{
 e.preventDefault();
 const body={title:get('subject').value.trim(),reference:get('reference').value.trim(),message:get('message').value.trim()};
 if(!body.title||!body.message)return notice('Enter a subject and a message.');
 const form=get('create');
 for(const field of form.elements)field.disabled=true;
 try{
  const id=await rpc('open',body);
  form.reset();
  notice('Request RF-'+String(id).padStart(5,'0')+' submitted. Select it to read or send messages.');
  await refresh();
  get('requests').scrollIntoView({block:'nearest'});
 }catch(err){explain(err,'Submission unconfirmed. Refresh your requests before trying again.');}
 finally{for(const field of form.elements)field.disabled=false;}
};
if(session){
 get('guest').hidden=true;
 get('member').hidden=get('exit').hidden=false;
 get('create').querySelector('button').disabled=true;
 get('refresh').onclick=refresh;
 refresh();
 setInterval(()=>{if(!document.hidden)refresh();},30000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
}else{
 get('enter').disabled=get('toggle').disabled=true;
 notice('Checking customer support availability…');
 post('/rest/v1/rpc/aegis_portal_ready',{}).then(ready=>{
  if(!ready)throw Error('Unavailable');
  get('enter').disabled=get('toggle').disabled=false;
  notice(location.search==='?expired'?'Session expired. Sign in again to view your requests.':'');
 }).catch(err=>explain(err,'Customer support is unavailable. Reload to try again.'));
}

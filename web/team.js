'use strict';
const team=(()=>{
 if(typeof judging!=='undefined'&&judging)return {active:false,locked:false,scope:"judge"};
 const get=id=>document.getElementById(id);
 const storageKey='aegis.team.'+new URL(teamUrl).hostname;
 const dialog=get('account');
 const login=get('login');
 const status=get('loginStatus');
 // A session ID fences off late responses after logout or account changes.
 function stored(store){
  try{return JSON.parse(window[store].getItem(storageKey));}catch{return null;}
 }
 const persistent='localStorage',temporary='sessionStorage';
 const store=stored(temporary)?temporary:persistent;
 let session=stored(store),pending;
 const active=!!session?.token;
 const locked=!!session&&!active;
 function current(){
  const saved=stored(store);
  if(!saved?.token||saved.id!==session.id||saved.uid!==session.uid){
   location.reload();
   throw Error('Team session changed');
  }
  return saved;
 }
 function expire(token){
  if(current().token!==token)return;
  window[store].setItem(storageKey,JSON.stringify({expired:true}));
  location.reload();
 }
 function credentials(result,role,id){
  if(!result.access_token||!(result.expires_in>0))throw Error('Invalid session');
  return {id,role,uid:result.user?.id,token:result.access_token,
   refresh:result.refresh_token,until:Date.now()+result.expires_in*1000};
 }
 async function renew(rejected){
  session=current();
  if(session.token!==rejected&&session.until>Date.now()+(session.refresh?60000:0))return session.token;
  if(!session.refresh){
   expire(session.token);
   throw Error('Sign in again');
  }
  const previous=session.token;
  try{
   const result=await request('/auth/v1/token?grant_type=refresh_token',null,{refresh_token:session.refresh});
   const next=credentials(result,session.role,session.id);
   if(current().token!==previous)return (session=current()).token;
   if(!next.refresh||next.uid!==session.uid){
    expire(previous);
    throw Error('Unexpected session');
   }
   window[store].setItem(storageKey,JSON.stringify(next));
   session=next;
   return next.token;
  }catch(err){
   if([400,401,403].includes(err.status))expire(previous);
   throw err;
  }
 }
 function access(rejected){
  // Serialize rotating refresh tokens across simultaneous reads, saves and tabs.
  if(!pending){
   const run=()=>renew(rejected);
   pending=(navigator.locks?navigator.locks.request(storageKey,run):run()).finally(()=>{pending=null;});
  }
  return pending;
 }
 async function authorized(action){
  let token=await access();
  try{return await action(token);}
  catch(err){
   if(err.status!==401)throw err;
   token=await access(token);
   try{return await action(token);}
   catch(retry){if(retry.status===401)expire(token);throw retry;}
  }
 }
 window.addEventListener('storage',e=>{
  if(store!==persistent||e.storageArea!==localStorage||(e.key!==storageKey&&e.key!==null))return;
  const next=stored(store);
  if(active&&next?.token&&next.id===session.id&&next.uid===session.uid)return;
  location.reload();
 });
 const open=()=>{menu(false);dialog.showModal();};
 if(dialog){
 get('accountButton').onclick=open;
 get('closeAccount').onclick=()=>dialog.close();
 get('localHint').onclick=open;
 }
 function headers(token){
  return {apikey:publishable,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})};
 }
 async function request(path,token,body){
  const res=await fetch(teamUrl+path,{headers:headers(token),cache:'no-store',redirect:'error',
   signal:AbortSignal.timeout(15000),...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  if(!res.ok){
   const err=Error('Supabase request failed');
   err.status=res.status;
   throw err;
  }
  return res.status===204?null:res.json();
 }
 async function read(token){
  const membership=await request('/rest/v1/aegis_members?select=role',token);
  if(!membership.length)throw Object.assign(Error('Missing membership'),{status:403});
  const rows=[];
  let last=0;
  while(true){
   const page=await request('/rest/v1/aegis_tickets?select=*&id=gt.'+last+'&order=id.asc&limit=500',token);
   rows.push(...page);
   if(page.length<500)break;
   last=page.at(-1).id;
  }
  return {role:membership[0].role,rows};
 }
 async function logout(token){
  try{await request('/auth/v1/logout?scope=local',token,{});}catch{}
 }
 function tools(op,p={}){
  return authorized(token=>request('/rest/v1/rpc/aegis_tools',token,{op,p}));
 }
 const lookup=reference=>authorized(token=>request('/functions/v1/shopify-order',token,{reference}));
 if(!dialog){
  if(locked)location.replace('/');
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  return {active,locked,role:session?.role,tools,lookup,
   sandbox:(reference,action,params={})=>authorized(token=>request('/functions/v1/shopify-order',token,{operation:'sandbox',reference,action,...params})),
   shopSignal:()=>authorized(token=>request('/rest/v1/aegis_shop_signal?select=revision',token)),
   subscribeShop:()=>authorized(token=>request('/functions/v1/shopify-order',token,{operation:'subscribe'})),
   checkShop:()=>authorized(token=>request('/functions/v1/shopify-order',token,{operation:'connection'})),
   payments:(op,p={})=>authorized(token=>request('/rest/v1/rpc/aegis_test_payments',token,{op,p}))};
 }
 if(locked){
  get('accountTitle').textContent='Team session expired';
  get('accountNote').textContent='Sign in again to see shared tickets. Switching to local shows only tickets saved in this browser.';
  get('closeAccount').hidden=true;
  get('useLocal').hidden=false;
  get('remember').checked=store===persistent;
  get('useLocal').onclick=()=>{window[store].removeItem(storageKey);location.reload();};
  dialog.oncancel=e=>e.preventDefault();
  open();
 }
 login.onsubmit=async e=>{
  e.preventDefault();
  const button=get('signIn');
  button.disabled=true;
  status.textContent='Checking membership…';
  let token;
  try{
   const result=await request('/auth/v1/token?grant_type=password',null,
     {email:get('loginEmail').value.trim(),password:get('loginPassword').value});
   token=result.access_token;
   const code=get('invitation').value.trim();
   if(code)await request('/rest/v1/rpc/aegis_tools',token,{op:'claim',p:{code}});
   get('invitation').value='';
   const {role}=await read(token);
   const destination=get('remember').checked?persistent:temporary;
   window[destination].setItem(storageKey,JSON.stringify(credentials(result,role,crypto.randomUUID())));
   if(store!==destination&&locked)window[store].removeItem(storageKey);
   location.reload();
  }catch(err){
   if(token)void logout(token);
   status.textContent=err.status===404?'Team tables are missing. Ask the project owner to run setup.sql.':
     err.status===403?'Check your invitation code, confirmed email and team membership.':
     err.status===400||err.status===401?'Sign-in failed. Check your email and password.':
     'Could not open the team workspace. Check the connection and browser storage.';
  }finally{get('loginPassword').value='';button.disabled=false;}
 };
 dialog.addEventListener('close',()=>{login.reset();status.textContent='';});
 if(active){
  get('accountButton').textContent='Team · '+session.role;
  get('accountTitle').textContent='Shared ticket queue';
  get('login').hidden=true;
  get('logout').hidden=false;
  get('accountNote').textContent='Role · '+session.role+'. Tickets and saved refund reviews are shared. Sign out to return to your browser records.';
  get('localHint').textContent='Team · '+session.role;
  document.querySelector('#rail .local').innerHTML='<span>Team tickets</span><p>Shared with approved members. Saved reviews are shared.</p>';
  get('logout').onclick=()=>{
   session=current();
   window[store].removeItem(storageKey);
   void fetch(teamUrl+'/auth/v1/logout?scope=local',{method:'POST',headers:headers(session.token),keepalive:true}).catch(()=>{});
   location.replace(location.pathname);
  };
  window.addEventListener('online',()=>{if(!document.hidden)load();});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
 }
 // Broadcast only a refresh hint. Never send ticket data, IDs or credentials
 // to the public channel. All reads still require an authenticated RLS check.
 let socket,joined=false,ref=0;
 const topic='realtime:aegis-refresh-v1';
 function push(event,payload,room=topic){
  if(socket?.readyState===WebSocket.OPEN)
   socket.send(JSON.stringify({topic:room,event,payload,ref:String(++ref)}));
 }
 function watch(refresh){
  let heartbeat,retry,queued,backoff=3000,pong=0,lastRead=0;
  const state=text=>{get('syncState').textContent=text;};
  function connect(){
   if(document.hidden)return;
   const url=teamUrl.replace('https:','wss:')+'/realtime/v1/websocket?apikey='+encodeURIComponent(publishable)+'&vsn=1.0.0';
   const ws=socket=new WebSocket(url);
   ws.onopen=()=>{
    if(socket!==ws)return;
    push('phx_join',{config:{broadcast:{self:false,ack:false},presence:{enabled:false},postgres_changes:[],private:false}});
    pong=Date.now();
    heartbeat=setInterval(()=>{
     if(Date.now()-pong>55000)ws.close();
     else push('heartbeat',{},'phoenix');
    },20000);
   };
   ws.onmessage=e=>{
    if(socket!==ws)return;
    let msg;
    try{msg=JSON.parse(e.data);}catch{return;}
    if(msg.event==='phx_reply'&&msg.payload?.status==='ok'){
     pong=Date.now();
     if(msg.topic===topic&&!joined){joined=true;backoff=3000;state('Team · live updates');}
    }else if(msg.event==='phx_error'||msg.event==='phx_close'||msg.payload?.status==='error')ws.close();
    else if(joined&&msg.topic===topic&&msg.event==='broadcast'&&msg.payload?.event==='refresh'&&!queued){
     queued=setTimeout(()=>{
      queued=null;
      lastRead=Date.now();
      if(!document.hidden)refresh();
     },Math.max(350,lastRead+5000-Date.now()));
    }
   };
   ws.onclose=()=>{
    if(socket!==ws)return;
    clearInterval(heartbeat);
    joined=false;
    state('Team · 30s refresh');
    if(!document.hidden){retry=setTimeout(connect,backoff);backoff=Math.min(60000,backoff*2);}
   };
  }
  function stop(){
   clearTimeout(retry);clearInterval(heartbeat);clearTimeout(queued);queued=null;
   joined=false;socket?.close();socket=null;
   state('Team · 30s refresh');
  }
  document.addEventListener('visibilitychange',()=>{stop();if(!document.hidden)connect();});
  window.addEventListener('pagehide',stop);
  if('WebSocket' in window)connect();
 }
 return {
  active,locked,tools,lookup,
  conversation:(name,body)=>authorized(token=>request("/rest/v1/rpc/aegis_"+name,token,body)),
  scope:active?'team.'+(session.uid||'session'):'local',
  watch,
  announce(){if(joined)push('broadcast',{type:'broadcast',event:'refresh',payload:{}});},
  get role(){return session?.role;},
  async list(){
   try{
    const data=await authorized(read);
    if(data.role!==session.role){expire(session.token);throw Error("Membership changed");}
    return data.rows;
   }catch(e){
    if(e.status===403)expire(session.token);
    throw e;
   }
  },
  save:(id,expected,fields,work_note)=>authorized(token=>request('/rest/v1/rpc/aegis_save',token,
    {ticket_id:id,expected,fields,work_note}))
 };
})();

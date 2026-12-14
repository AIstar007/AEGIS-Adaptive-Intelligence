'use strict';
// Supabase publishable browser key. All data access is enforced by Postgres.
const teamUrl='https://wyydljfqkmpbhohktkbk.supabase.co';
const publishable='sb_publishable_8DWA21EXdxTqURR8vvnAmQ_AWeah6Sx';

const team=(()=>{
 const get=id=>document.getElementById(id);
 const storageKey='aegis.team.'+new URL(teamUrl).hostname;
 const dialog=get('account');
 const login=get('login');
 const status=get('loginStatus');
 let session=null,expiryTimer;
 try{session=JSON.parse(sessionStorage.getItem(storageKey));}catch{}
 const clear=()=>{try{sessionStorage.removeItem(storageKey);}catch{}};
 if(session&&session.until<=Date.now()){clear();session=null;}
 const active=!!session;
 const open=()=>{menu(false);dialog.showModal();};
 get('accountButton').onclick=open;
 get('closeAccount').onclick=()=>dialog.close();
 get('localHint').onclick=open;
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
 function end(){
  clear();
  location.replace(location.pathname);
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
   const {role}=await read(token);
   sessionStorage.setItem(storageKey,JSON.stringify({role,uid:result.user?.id,token,until:Date.now()+result.expires_in*1000}));
   location.reload();
  }catch(err){
   if(token)void logout(token);
   status.textContent=err.status===404?'Team tables are missing. Ask the project owner to run setup.sql.':
     err.status===403?'Ask the project owner to add your user ID to the team.':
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
  get('accountNote').textContent='Role · '+session.role+'. Only tickets sync. Sign out to return to your browser records.';
  get('localHint').textContent='Team · '+session.role;
  document.querySelector('#rail .local').innerHTML='<span>Team tickets</span><p>Shared with approved members. Refund reviews stay on this device.</p>';
  get('logout').onclick=()=>{
   clear();
   void fetch(teamUrl+'/auth/v1/logout?scope=local',{method:'POST',headers:headers(session.token),keepalive:true}).catch(()=>{});
   end();
  };
  expiryTimer=setTimeout(end,Math.max(0,session.until-Date.now()));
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
   if(document.hidden||Date.now()>=session.until)return;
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
  active,
  scope:active?'team.'+(session.uid||'session'):'local',
  watch,
  announce(){if(joined)push('broadcast',{type:'broadcast',event:'refresh',payload:{}});},
  get role(){return session?.role;},
  async list(){
   try{
    const data=await read(session.token);
    if(data.role!==session.role){end();return [];}
    return data.rows;
   }catch(e){
    if([401,403].includes(e.status))end();
    throw e;
   }
  },
  save:(id,expected,fields,work_note)=>request('/rest/v1/rpc/aegis_save',session.token,
    {ticket_id:id,expected,fields,work_note})
 };
})();

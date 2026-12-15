'use strict';
function conversation(ticket,rpc,readOnly,changed){
 const box=document.createElement('dialog');
 box.className='conversation';
 box.setAttribute('aria-labelledby','threadTitle');
 box.innerHTML=`<div class="threadHeading"><strong id="threadTitle"></strong><button aria-label="Close messages" type="button">✕</button></div>
 <section aria-live="polite" aria-label="Messages"></section><small role="status">Loading messages…</small>
 <form><label>Public reply · visible to the customer and support team<textarea maxlength="1500" required rows="3" placeholder="Write a reply without private details"></textarea></label>
 <button type="submit">Send reply</button></form>`;
 document.body.append(box);
 const feed=box.querySelector('section'),status=box.querySelector('small'),form=box.querySelector('form');
 const input=form.querySelector('textarea'),submit=form.querySelector('button');
 box.querySelector('strong').textContent='RF-'+String(ticket.id).padStart(5,'0')+' · Messages';
 box.querySelector('button').onclick=()=>box.close();
 form.hidden=readOnly||ticket.stage==='Resolved';
 let version=0,count=0;
 async function refresh(){
  if(!box.open||document.hidden)return;
  const seq=++version;
  try{
   const messages=await rpc('thread',{target:ticket.id});
   if(!box.open||seq!==version)return;
   if(!messages.length){form.hidden=true;status.textContent='Conversation unavailable.';return;}
   if(messages.length!==count){
    const follow=feed.scrollHeight-feed.clientHeight-feed.scrollTop<45;
    count=messages.length;
    feed.replaceChildren(...messages.map(m=>{
     const item=document.createElement('article'),who=document.createElement('b');
     item.className=m.sender==='Support'?'supportMsg':'customerMsg';
     who.textContent=m.sender+' · '+new Date(m.sent).toLocaleString();
     item.append(who,document.createTextNode(m.body));
     return item;
    }));
    if(follow)feed.scrollTop=feed.scrollHeight;
   }
   if(form.hidden)status.textContent='Read only';
   else if(status.textContent!=='Send unconfirmed. Check messages before retrying.')status.textContent='Keep passwords and payment details private.';
  }catch{if(seq===version)status.textContent='Unable to refresh messages. Retrying…';}
 }
 form.onsubmit=async e=>{
  e.preventDefault();
  if(!input.value.trim()||submit.disabled)return;
  submit.disabled=input.readOnly=true;
  try{
   await rpc('reply',{target:ticket.id,message:input.value.trim()});
   input.value='';
   status.textContent='Sent';
   feed.scrollTop=feed.scrollHeight;
   changed();
   await refresh();
  }catch(err){
   status.textContent=err.status===409?'Resolved. Open a new request for further help.':err.status===429?'Too many messages. Wait a minute.':'Send unconfirmed. Check messages before retrying.';
  }finally{submit.disabled=input.readOnly=false;}
 };
 const timer=setInterval(refresh,15000);
 box.onclose=()=>{clearInterval(timer);box.remove();};
 box.showModal();
 refresh();
}

'use strict';
(()=>{
 if(!team.active||team.role!=='supervisor')return;
 const by=id=>document.getElementById(id),panel=by('admin');
 const message=s=>by('adminNotice').textContent=s;
 const node=(tag,label)=>{const n=document.createElement(tag);n.textContent=label;return n;};
 function button(label,action){
  const b=node('button',label);b.onclick=action;return b;
 }
 function row(m,pending){
  const div=node('div','');
  div.append(node('span',m.email+(m.self?' · You':'')+(pending?' · '+m.role+' · expires '+new Date(m.expires).toLocaleString():'')));
  if(pending){
   div.append(button('Cancel invite',()=>change('cancel',{email:m.email},'Cancel invitation for '+m.email+'?')));
  }else if(m.self)div.append(node('b',m.role));
  else{
   const select=node('select','');
   select.setAttribute('aria-label','Role for '+m.email);
   for(const role of ['viewer','agent','supervisor'])select.add(new Option(role,role));
   select.value=m.role;
   const base={id:m.id,expected:m.role};
   div.append(select,button('Apply',()=>{
    if(select.value!==m.role)change('role',{...base,role:select.value},'Change '+m.email+' to '+select.value+'?'+(select.value==='supervisor'?' Supervisors can grant access to others.':''));
   }),button('Remove',()=>change('remove',base,'Remove team access for '+m.email+'? Their account will remain.')));
  }
  return div;
 }
 function render(data){
  for(const group of ['members','pending','audit']){
   const list=by(group);
   list.replaceChildren(...data[group].map(m=>group==='audit'?
    node('div',new Date(m.happened).toLocaleString()+' · '+m.actor+' · '+m.operation+' · '+m.target+' '+(m.assigned||'')):row(m,group==='pending')));
   if(!list.childElementCount)list.textContent='None';
  }
 }
 let busy=false,invited='';
 async function change(op,p={},question){
  if(busy||(question&&!confirm(question)))return;
  busy=true;
  message('Checking access…');
  try{
   const result=await team.tools(op,p);
   if(!panel.open)return;
   if(op==='invite'){
    invited=p.email;
    by('issued').hidden=false;
    by('code').value=result;
    by('inviteForm').reset();
   }else if(op==='cancel'&&p.email===invited)clearCode();
   const data=op==='roster'?result:await team.tools('roster');
   if(panel.open){render(data);message(op==='roster'?'':op==='invite'?'Code created. No email sent.':'Access updated.');}
  }catch(e){message(e.status===403?'Supervisor session required. Sign in again.':e.status===409?'Membership changed. Reopen this panel.':'Could not confirm the change. Check the address and reopen the team list.');}
  finally{busy=false;}
 }
 function clearCode(){by('issued').hidden=true;by('code').value='';invited='';}
 by('manage').hidden=false;
 by('manage').onclick=()=>{panel.showModal();change('roster');};
 by('dismissAdmin').onclick=()=>panel.close();
 panel.onclose=()=>{clearCode();by('inviteForm').reset();render({members:[],pending:[],audit:[]});};
 by('inviteForm').onsubmit=e=>{e.preventDefault();change('invite',{email:by('inviteEmail').value.trim(),role:by('inviteRole').value});};
 by('copyCode').onclick=async()=>{
  try{
   await navigator.clipboard.writeText('AEGIS invitation for '+invited+'. Register and confirm your email at '+location.origin+'/support.html if needed. Open '+location.origin+' → Team sign-in → Have a team invitation? Code valid for 48 hours: '+by('code').value);
   message('Invitation copied.');
  }catch{by('code').select();message('Copy the selected code manually.');}
 };
})();

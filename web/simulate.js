'use strict';
(()=>{
 const code=location.hash.slice(1);
 history.replaceState(null,'',location.pathname);
 const get=id=>document.getElementById(id);
 async function run(action){
  get('choices').hidden=true;
  get('msg').textContent='Checking…';
  try{
   if(!/^[a-f0-9-]{36}$/.test(code))throw Error();
   const res=await fetch(teamUrl+'/rest/v1/rpc/aegis_test_checkout',{
    method:'POST',headers:{apikey:publishable,'Content-Type':'application/json'},
    body:JSON.stringify({action,code}),redirect:'error',signal:AbortSignal.timeout(12000)
   });
   if(!res.ok)throw Error();
   const data=await res.json();
   if(action==='preview'){
    get('value').textContent=(data.amount/100).toLocaleString('en-IN',{style:'currency',currency:'INR'});
    get('msg').textContent='One test result allowed until '+new Date(data.expires).toLocaleTimeString()+'.';
    get('choices').hidden=false;
   }else get('msg').textContent=data==='Collected'?'Test collection recorded. Awaiting reconciliation.':'Test failure recorded.';
  }catch{get('msg').textContent='Link unavailable, expired or already used. Check the test ledger for the latest result.';}
 }
 for(const action of ['success','fail'])get(action).onclick=()=>run(action);
 run('preview');
})();

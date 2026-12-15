import assert from 'node:assert/strict';
import {lookup} from '../supabase/functions/shopify-order/lookup.ts';
const conf={SUPABASE_URL:'https://local.invalid',SUPABASE_ANON_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'secret',
 SHOPIFY_STORE_DOMAIN:'test.myshopify.com',SHOPIFY_ADMIN_TOKEN:'token'};
const cash={amount:'1878.00',currencyCode:'INR'};
const sale={id:'gid://shopify/OrderTransaction/1',kind:'SALE',gateway:'bogus',test:true,status:'SUCCESS',
 amountSet:{shopMoney:cash,presentmentMoney:cash}};
const order={id:'gid://shopify/Order/1',name:'#1001',test:true,cancelledAt:null,displayFinancialStatus:'PAID',
 transactions:[sale],totalReceivedSet:{shopMoney:cash},totalRefundedSet:{shopMoney:{...cash,amount:'0'}}};
let dev=true,write=false,role='agent',row,mutations=0,receipt,timeout=false;
globalThis.fetch=async(url,opts)=>{
 const body=opts.body&&JSON.parse(opts.body);
 if(url.endsWith('/user'))return Response.json({id:'fixture'});
 if(url.includes('aegis_members'))return Response.json([{user_id:'fixture',role}]);
 if(url.includes('shopify_sandbox_refunds')){
  assert.equal(opts.headers.apikey,'secret');
  if(opts.method==='POST')row={...body,id:'uuid',state:'requested'};
  if(opts.method==='PATCH'){
   if(!url.endsWith('state=eq.'+row.state))return Response.json([]);
   row={...row,...body};
  }
  return Response.json(row?[row]:[]);
 }
 assert.equal(opts.headers['X-Shopify-Access-Token'],'token');
 assert(!opts.headers.apikey);
 const shop={plan:{partnerDevelopment:dev}};
 if(body.query.startsWith('mutation')){
  mutations++;
  const {input,key}=body.variables;
  assert.equal(key,row.id);assert.equal(input.transactions[0].amount,'100.00');
  assert.equal(input.notify,false);assert.equal(input.allowOverRefunding,false);
  const part={...cash,amount:'100'};
  receipt={id:'gid://shopify/Refund/123',note:input.note,transactions:{nodes:[{...sale,kind:'REFUND',
   parentTransaction:{id:sale.id},amountSet:{shopMoney:part,presentmentMoney:part}}]}};
  if(timeout)throw Error('lost reply');
  return Response.json({data:{refundCreate:{refund:receipt}}});
 }
 if(body.query.includes('Reconcile'))return Response.json({data:{order:{refunds:[receipt]}}});
 return Response.json({data:{shop,order,orders:{nodes:[order],pageInfo:{hasNextPage:false}},
  currentAppInstallation:{accessScopes:write?[{handle:'write_orders'}]:[]}}});
};
async function call(action,amount=10000){
 const req=new Request('https://fixture.invalid',{method:'POST',headers:{authorization:'Bearer fixture'},
  body:JSON.stringify({operation:'sandbox',reference:'1001',id:'uuid',action,amount})});
 return (await lookup(req,k=>conf[k])).json();
}
dev=false;assert.equal((await call('request')).status,'blocked');dev=true;
order.test=false;assert.equal((await call('request')).status,'blocked');order.test=true;
sale.test=false;assert.equal((await call('request')).status,'invalid_request');sale.test=true;
sale.gateway='other';assert.equal((await call('request')).status,'invalid_request');sale.gateway='bogus';
for(const n of [0,-1,1.2,187801])assert.equal((await call('request',n)).status,'invalid_request');
assert.equal((await call('request')).history[0].state,'requested');
assert.equal((await call('approve')).status,'stale');
role='supervisor';assert.equal((await call('approve')).status,'stale');
write=true;cash.amount='1200';assert.equal((await call('approve')).status,'stale');cash.amount='1878';
assert.equal(mutations,0);
assert.equal((await call('reject')).history[0].state,'rejected');
await call('request');
await Promise.all([call('approve',1),call('approve',1)]);
assert.equal(mutations,1);assert.equal(row.state,'completed');
timeout=true;row=null;
await call('request');await call('approve');
assert.equal(row.state,'processing');await call('approve');
assert.equal((await call('inspect')).history[0].state,'completed');
assert.equal(mutations,2);
console.log('Sandbox isolation, limits, approvals, concurrency and receipt recovery passed');

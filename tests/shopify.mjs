import assert from 'node:assert/strict';
import {lookup} from '../supabase/functions/shopify-order/lookup.ts';
const config={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'publishable'};
let denial,scopes;
let role='viewer',sent=0,oauth=0;
const plan={partnerDevelopment:false};
const order={test:false,name:'#123',email:'private@example.invalid',displayFinancialStatus:'PARTIALLY_REFUNDED',displayFulfillmentStatus:'FULFILLED',
 totalReceivedSet:{shopMoney:{amount:'549.99',currencyCode:'INR'}},totalRefundedSet:{shopMoney:{amount:'10',currencyCode:'INR'}}};
const orders={nodes:[order],pageInfo:{hasNextPage:false}};
globalThis.fetch=async(url,opts)=>{
 if(url.includes('fixture.invalid'))return Response.json(url.endsWith('/user')?{id:'a'}:[{user_id:'a',role}]);
 assert(url.startsWith('https://sample.myshopify.com/admin/'));
 assert.equal(opts.redirect,'error');
 if(url.endsWith('access_token')){oauth++;return Response.json({access_token:'server',expires_in:86400});}
 assert.equal(opts.headers['X-Shopify-Access-Token'],'server');
 assert(!/email|address|mutation/i.test(opts.body));
 sent++;
 if(opts.body.includes('currentAppInstallation'))return Response.json({data:{currentAppInstallation:{accessScopes:scopes}}});
 if(denial)return Response.json({errors:[{message:denial,extensions:{code:'ACCESS_DENIED'}}],data:{orders,shop:{plan}}});
 return Response.json({data:{orders,shop:{plan}}});
};
const call=async(reference='123')=> (await lookup(new Request('https://test.invalid',{method:'POST',headers:{authorization:'Bearer fixture'},body:JSON.stringify(reference===null?{operation:"connection"}:{reference})}),k=>config[k])).json();
assert.equal((await call()).status,'denied');
assert.equal((await call(null)).status,'denied');
role='agent';
assert.equal((await call()).status,'disconnected');
Object.assign(config,{SHOPIFY_STORE_DOMAIN:'sample.myshopify.com',SHOPIFY_CLIENT_ID:'demo',SHOPIFY_CLIENT_SECRET:'secret'});
assert.equal((await call('TEST-22')).status,'invalid');
assert.equal(sent,0);
const result=await call();
assert.equal(result.paid,54999);
assert.equal(result.refunded,1000);
assert(!JSON.stringify(result).includes('private'));
assert.equal((await call('12')).status,'missing');
orders.nodes.push(order);
assert.equal((await call()).status,'ambiguous');
orders.nodes.pop();
order.totalReceivedSet.shopMoney.currencyCode='USD';
assert.equal((await call()).status,'currency');
order.test=true;
assert.equal((await call()).status,'test');
plan.partnerDevelopment=true;
assert.equal((await call(null)).sample,'123');
orders.nodes=[];
assert.deepEqual(await call(null),{status:'connected',hasOrders:false,dev:true,sample:null});
orders.nodes=[order];
const preview=await call();
assert.equal(preview.status,'development');
assert.equal(preview.previewReceived,'549.99 USD');
assert(!('paid' in preview)&&!('refunded' in preview));
order.test=false;
assert.equal((await call()).status,'development');
delete plan.partnerDevelopment;
assert.equal((await call()).status,'unavailable');
assert.equal(oauth,1);
console.log('Store authorization, isolation, token reuse, exact match, INR and privacy passed');

for(const ref of [null,'123']){
 denial='Not approved to access the Order object. private';
 assert.deepEqual(await call(ref),{status:'protected'});
 denial='Access denied private';
 scopes=[];
 assert.deepEqual(await call(ref),{status:'scope'});
 for(const handle of ['read_orders','write_orders']){
  scopes=[{handle}];
  assert.deepEqual(await call(ref),{status:'restricted'});
 }
 scopes=null;
 assert.deepEqual(await call(ref),{status:'access_unknown'});
}
console.log('Access diagnostics and redaction passed');

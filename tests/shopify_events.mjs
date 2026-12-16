import {receive} from '../supabase/functions/shopify-events/receive.ts';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
const config={SHOPIFY_STORE_DOMAIN:'store.myshopify.com',SHOPIFY_CLIENT_SECRET:'fixture',SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'server'};
let calls=0;
globalThis.fetch=async (url,opts)=>{
 assert(url.startsWith(config.SUPABASE_URL+'/rest/v1/aegis_shop_signal?'));
 assert.deepEqual(Object.keys(JSON.parse(opts.body)),['revision']);
 calls++;return new Response(null,{status:204});
};
const body='{"id":101}';
const send=(data,domain=config.SHOPIFY_STORE_DOMAIN)=>receive(new Request('https://fixture.invalid',{method:'POST',body:data,
 headers:{'X-Shopify-Shop-Domain':domain,'X-Shopify-Topic':'orders/updated','X-Shopify-Hmac-Sha256':createHmac('sha256','fixture').update(body).digest('base64')}}),k=>config[k]);
assert.equal((await send(body+' ')).status,401);
assert.equal((await send(body,'other')).status,401);
assert.equal((await send(body)).status,204);
assert.equal(calls,1);
console.log('Webhook signature, domain and payload isolation passed');

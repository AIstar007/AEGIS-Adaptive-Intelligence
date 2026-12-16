import {extra,money,sandbox} from './sandbox.ts';
// Supabase Auth validates the presented JWT, then RLS verifies membership.
const query = `query Lookup($filter: String!) {
  shop { plan { partnerDevelopment } }
  orders(first: 10, query: $filter) {
    pageInfo { hasNextPage }
    nodes {
      id name test cancelledAt displayFinancialStatus displayFulfillmentStatus
      totalReceivedSet { shopMoney { amount currencyCode } }
      totalRefundedSet { shopMoney { amount currencyCode } }
    }
  }
}`;
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store'
};
const reply=(status:string,code=200,fields={})=>Response.json({status,...fields},{status:code,headers:cors});
let cached:{token:string,until:number}|undefined;
async function access(host:string,env:(key:string)=>string|undefined){
  if(cached&&cached.until>Date.now())return cached.token;
  const client_id=env('SHOPIFY_CLIENT_ID'),client_secret=env('SHOPIFY_CLIENT_SECRET');
  if(!client_id||!client_secret)return env('SHOPIFY_ADMIN_TOKEN');
  const res=await fetch(host+'/admin/oauth/access_token',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
    body:new URLSearchParams({grant_type:'client_credentials',client_id,client_secret})
  });
  if(!res.ok)throw Error('Store authorization');
  const data=await res.json();
  if(!data.access_token)throw Error('Missing access token');
  cached={token:data.access_token,until:Date.now()+(Number(data.expires_in)-120)*1000};
  return cached.token;
}
type ShopifyError={message?:string,extensions?:{code?:string}};
async function diagnose(url:string,headers:Record<string,string>,errors:ShopifyError[]){
  // A granted scope alone does not guarantee access to the Order object.
  cached=undefined;
  if(errors.some(e=>/protected[-_ ]customer[-_ ]data|not approved to access the order object/i.test(e.message||'')))return reply('protected');
  try{
    const result=await fetch(url,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(4000),
      body:JSON.stringify({query:'{ currentAppInstallation { accessScopes { handle } } }'})});
    if(result.ok){
      const {data,errors}=await result.json();
      const scopes=data?.currentAppInstallation?.accessScopes;
      if(!errors?.length&&Array.isArray(scopes)&&scopes.every(s=>typeof s?.handle==='string')){
        return reply(scopes.some(s=>['read_orders','write_orders'].includes(s.handle))?'restricted':'scope');
      }
    }
  }catch{ /* Keep the original denial if Shopify cannot confirm the scopes. */ }
  return reply('access_unknown');
}
export async function lookup(req:Request,env:(key:string)=>string|undefined){
  if(req.method==='OPTIONS')return new Response(null,{headers:cors});
  if(req.method!=='POST')return reply('method',405);
  const authorization=req.headers.get('authorization')||'';
  if(!/^Bearer [^ ]+$/i.test(authorization))return reply('signin',401);
  const base=env('SUPABASE_URL'),apikey=env('SUPABASE_ANON_KEY');
  if(!base||!apikey)return reply('unavailable',503);
  try{
    const auth={headers:{authorization,apikey},redirect:'error' as const,signal:AbortSignal.timeout(4000)};
    const user=await fetch(base+'/auth/v1/user',auth);
    if(!user.ok)return reply('signin',user.status>=500?503:401);
    const {id}=await user.json();
    const res=await fetch(base+'/rest/v1/aegis_members?select=user_id,role',auth);
    if(!res.ok)return reply('unavailable',503);
    const members=await res.json();
    if(!id||!members.some((m:{user_id:string,role:string})=>m.user_id===id&&['agent','supervisor'].includes(m.role)))return reply('denied',403);
    const body=await req.json();
    const subscribe=body.operation==='subscribe';
    const check=body.operation==='connection'||subscribe;
    if(subscribe&&!members.some((m:{user_id:string,role:string})=>m.user_id===id&&m.role==='supervisor'))return reply('denied',403);
    const ref=body.reference;
    if(!check&&(typeof ref!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.\/-]{0,63}$/.test(ref)||/^TEST-/i.test(ref)))return reply('invalid');
    const domain=env('SHOPIFY_STORE_DOMAIN')?.toLowerCase();
    if(!domain)return reply('disconnected');
    if(!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain))return reply('configuration');
    const host='https://'+domain;
    const token=await access(host,env).catch(()=>null);
    if(token===null)return reply('authorization');
    if(!token)return reply('disconnected');
    const url=host+'/admin/api/2026-04/graphql.json';
    const headers={'Content-Type':'application/json','X-Shopify-Access-Token':token};
    const result=await fetch(url,{
      method:'POST',signal:AbortSignal.timeout(5000),redirect:'error',
      headers,
      body:JSON.stringify(check?{query:`{
        shop { plan { partnerDevelopment } }
        orders(first:1,sortKey:CREATED_AT,reverse:true){ nodes { name } }
      }`}:{query,variables:{filter:'name:"'+ref+'"'}})
    });
    if(result.status===403)return diagnose(url,headers,[]);
    if(result.status===401){cached=undefined;return reply('configuration');}
    if(!result.ok)return reply('unavailable',503);
    const {errors,data}=await result.json();
    if(errors?.some((e:ShopifyError)=>e.extensions?.code==='ACCESS_DENIED'))return diagnose(url,headers,errors);
    if(check){
      const dev=data?.shop?.plan?.partnerDevelopment;
      if(errors?.length||typeof dev!=='boolean'||!Array.isArray(data?.orders?.nodes))return reply('unavailable',503);
      if(subscribe){
        if(!dev||!env('SHOPIFY_CLIENT_SECRET'))return reply('blocked');
        const uri=base+'/functions/v1/shopify-events';
        const graph=async(query:string,variables={})=>{
          const res=await fetch(url,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(4500),
            body:JSON.stringify({query,variables})});
          const json=await res.json();
          if(!res.ok||json.errors?.length)throw Error('Subscription unavailable');
          return json.data;
        };
        const existing=await graph('{webhookSubscriptions(first:100,topics:[ORDERS_UPDATED]){nodes{uri}}}');
        if(existing.webhookSubscriptions.nodes.some((n:{uri:string})=>n.uri===uri))return reply('subscribed');
        const created=await graph(`mutation Watch($input:WebhookSubscriptionInput!){
          webhookSubscriptionCreate(topic:ORDERS_UPDATED,webhookSubscription:$input){
            webhookSubscription{id} userErrors{field}
          }}`,{input:{uri,format:'JSON',includeFields:['id','updated_at']}});
        return reply(created.webhookSubscriptionCreate?.webhookSubscription?.id?'subscribed':'blocked');
      }
      const name=data.orders.nodes[0]?.name;
      const sample=dev&&typeof name==='string'?name.replace(/^#/,''):'';
      return reply('connected',200,{dev,hasOrders:!!name,
        sample:/^[a-zA-Z0-9][a-zA-Z0-9_.\/-]{0,63}$/.test(sample)&&!/^TEST-/i.test(sample)?sample:null});
    }
    if(errors?.length||!data?.orders)return reply('unavailable',503);
    const exact=data.orders.nodes.filter((o:{name:string})=>o.name===ref||o.name==='#'+ref);
    if(data.orders.pageInfo.hasNextPage||exact.length>1)return reply('ambiguous');
    if(!exact.length)return reply('missing');
    const order=exact[0];
    const dev=data.shop?.plan?.partnerDevelopment;
    if(typeof dev!=='boolean'||typeof order.test!=='boolean')return reply('unavailable',503);
    if(body.operation==='sandbox'){
      if(!dev||order.test!==true)return reply('blocked');
      const detail=await fetch(url,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(5000),
        body:JSON.stringify({query:`query SandboxOrder($id:ID!){
          shop { plan { partnerDevelopment } }
          currentAppInstallation { accessScopes { handle } }
          order(id:$id){ ${extra} test cancelledAt displayFinancialStatus
            totalReceivedSet { shopMoney { amount currencyCode } }
            totalRefundedSet { shopMoney { amount currencyCode } }
          }}`,variables:{id:order.id}})});
      if(!detail.ok)return reply('unavailable',503);
      const snapshot=await detail.json(),d=snapshot.data;
      if(snapshot.errors?.length||d?.shop?.plan?.partnerDevelopment!==true||d?.order?.id!==order.id)return reply('blocked');
      const write=d.currentAppInstallation.accessScopes.some((s:{handle:string})=>s.handle==='write_orders');
      if(!write)cached=undefined;
      const result=await sandbox({base,key:env('SUPABASE_SERVICE_ROLE_KEY')||'',actor:id,
        role:members.find((m:{user_id:string})=>m.user_id===id).role,domain,order:d.order,body,url,headers,write});
      return reply(result.status,200,result);
    }
    if(dev){
      const received=order.totalReceivedSet.shopMoney,returned=order.totalRefundedSet.shopMoney;
      return reply('development',200,{reference:ref,sandbox:order.test===true,financial:order.displayFinancialStatus,
        fulfillment:order.displayFulfillmentStatus,previewReceived:received.amount+' '+received.currencyCode,
        previewRefunded:returned.amount+' '+returned.currencyCode});
    }
    if(order.test)return reply('test');
    const got=order.totalReceivedSet.shopMoney,back=order.totalRefundedSet.shopMoney;
    if(got.currencyCode!=='INR'||back.currencyCode!=='INR')return reply('currency');
    const paid=money(got.amount),refunded=money(back.amount);
    if(!Number.isFinite(paid+refunded)||refunded>paid)return reply('inconsistent');
    return reply('found',200,{reference:ref,paid,refunded,cancelled:!!order.cancelledAt,
      financial:order.displayFinancialStatus,fulfillment:order.displayFulfillmentStatus,checked:Date.now()});
  }catch{return reply('unavailable',503);}
}

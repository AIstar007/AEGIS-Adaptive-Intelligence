// Shopify authenticates the exact request bytes. Only a change signal is retained.
export async function receive(req:Request,env:(name:string)=>string|undefined){
 const respond=(status:number)=>new Response(null,{status});
 if(req.method!=='POST')return respond(405);
 const secret=env('SHOPIFY_CLIENT_SECRET'),domain=env('SHOPIFY_STORE_DOMAIN')?.toLowerCase();
 const signature=req.headers.get('X-Shopify-Hmac-Sha256')||'';
 if(!secret||!domain||req.headers.get('X-Shopify-Shop-Domain')!==domain||
    req.headers.get('X-Shopify-Topic')!=='orders/updated'||!/^[A-Za-z0-9+/]{43}=$/.test(signature))return respond(401);
 if(!req.body||Number(req.headers.get('Content-Length'))>16384)return respond(413);
 try{
  const reader=req.body.getReader(),bytes=new Uint8Array(16384);
  let n=0;
  while(true){
   const {value,done}=await reader.read();
   if(done)break;
   if(n+value.length>bytes.length){await reader.cancel();return respond(413);}
   bytes.set(value,n); n+=value.length;
  }
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('HMAC',key,Uint8Array.from(atob(signature),c=>c.charCodeAt(0)),bytes.subarray(0,n)))return respond(401);
  const server=env('SUPABASE_SERVICE_ROLE_KEY'),base=env('SUPABASE_URL');
  if(!server||!base)return respond(503);
  const saved=await fetch(base+'/rest/v1/aegis_shop_signal?singleton=eq.true',{
   method:'PATCH',headers:{apikey:server,Authorization:'Bearer '+server,'Content-Type':'application/json'},
   body:JSON.stringify({revision:crypto.randomUUID()}),redirect:'error',signal:AbortSignal.timeout(3000)});
  return respond(saved.ok?204:503);
 }catch{return respond(503);}
}

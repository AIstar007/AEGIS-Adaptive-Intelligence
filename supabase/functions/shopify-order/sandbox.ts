// Only called after Supabase Auth, membership and exact Shopify order checks.
type Money={amount:string,currencyCode:string};
type Transaction={id:string,test:boolean,kind:string,status:string,gateway:string,
 amountSet:{shopMoney:Money,presentmentMoney:Money},parentTransaction?:{id:string}};
type Order={id:string,test:boolean,cancelledAt:string|null,displayFinancialStatus:string,
 totalReceivedSet:{shopMoney:Money},totalRefundedSet:{shopMoney:Money},transactions:Transaction[]};
type Row={id:string,state:string,amount:number,paid:number,refunded:number,parent_gid:string,
 requester:string,supervisor?:string,created_at:string,reviewed_at?:string,finished_at?:string,receipt?:string};
export function money(n:string){
  if(typeof n!=='string'||!/^\d{1,10}(\.\d{1,2})?$/.test(n))return NaN;
  const [whole,part='']=n.split('.');
  return Number(whole)*100+Number(part.padEnd(2,'0'));
}
const cents=(m:Money)=>m?.currencyCode==='INR'?money(m.amount):NaN;
const fields=`id kind status gateway test parentTransaction { id }
 amountSet { shopMoney { amount currencyCode } presentmentMoney { amount currencyCode } }`;
export const extra=`id transactions(first:100) { ${fields} }`;
const receiptFields=`id transactions(first:2){ nodes { ${fields} } }`;
const mutation=`mutation Sandbox($input:RefundInput!, $key:String!){
 refundCreate(input:$input) @idempotent(key:$key) {
  refund { ${receiptFields} } userErrors { field message }
 }
}`;
type Context={base:string,key:string,actor:string,role:string,domain:string,order:Order,
 body:{action:string,id?:string,amount?:number},url:string,headers:Record<string,string>,write:boolean};
export async function sandbox(ctx:Context){
 const {base,key,actor,role,domain,order,body,url,headers,write}=ctx;
 if(!key||order.test!==true||!/^gid:\/\/shopify\/Order\/\d+$/.test(order.id))return {status:'blocked'};
 const api=base+'/rest/v1/shopify_sandbox_refunds';
 const filter='store=eq.'+domain+'&order_gid=eq.'+encodeURIComponent(order.id);
 async function journal(method:string,path:string,payload?:object):Promise<Row[]>{
  const r=await fetch(api+path,{method,headers:{apikey:key,Authorization:'Bearer '+key,
    'Content-Type':'application/json',Prefer:'return=representation'},redirect:'error',
    signal:AbortSignal.timeout(4000),body:payload?JSON.stringify(payload):undefined});
  if(!r.ok)throw Error('Journal unavailable');
  return r.json();
 }
 async function graphql(query:string,variables:object){
  const r=await fetch(url,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(6000),
    body:JSON.stringify({query,variables})});
  if(!r.ok)throw Error('Confirm with Shopify');
  const result=await r.json();
  if(result.errors?.length)throw Error('Confirm with Shopify');
  return result.data;
 }
 const rows=()=>journal('GET','?'+filter+'&order=created_at.desc&limit=30');
 const paid=cents(order.totalReceivedSet.shopMoney),refunded=cents(order.totalRefundedSet.shopMoney);
 const txs=order.transactions;
 const sales=txs.filter(t=>['SALE','CAPTURE'].includes(t.kind)&&t.status==='SUCCESS');
 const sale=sales[0];
 const matches=(tx:Transaction,n:number)=>tx.test===true&&tx.gateway==='bogus'&&tx.status==='SUCCESS'&&
  cents(tx.amountSet.shopMoney)===n&&cents(tx.amountSet.presentmentMoney)===n;
 const eligible=order.cancelledAt===null&&['PAID','PARTIALLY_REFUNDED'].includes(order.displayFinancialStatus)&&
  paid>refunded&&refunded>=0&&sales.length===1&&txs.length<100&&matches(sale,paid)&&
  /^gid:\/\/shopify\/OrderTransaction\/\d+$/.test(sale.id)&&
  txs.every(t=>t.test===true&&['SUCCESS','FAILURE','ERROR'].includes(t.status));
 const active=(await rows()).find(r=>['requested','processing'].includes(r.state));
 const now=()=>new Date().toISOString();
 const patch=(r:Row,values:object)=>journal('PATCH','?'+filter+'&id=eq.'+r.id+'&state=eq.'+r.state,values);
 function confirmed(receipt:{id:string,transactions:{nodes:Transaction[]}},r:Row){
  const list=receipt?.transactions?.nodes;
  return receipt?.id&&list?.length===1&&list[0].kind==='REFUND'&&
   list[0].parentTransaction?.id===r.parent_gid&&matches(list[0],r.amount);
 }
 let notice='';
 if(body.action==='request'){
  const amount=body.amount;
  if(!eligible||active||typeof amount!=='number'||!Number.isSafeInteger(amount)||amount<=0||amount>paid-refunded)
   return {status:'invalid_request'};
  await journal('POST','',{store:domain,order_gid:order.id,parent_gid:sale.id,amount,paid,refunded,requester:actor});
 }else if(body.action==='approve'||body.action==='reject'){
  if(role!=='supervisor'||!active||active.state!=='requested'||body.id!==active.id)return {status:'stale'};
  const approve=body.action==='approve';
  if(approve&&(!eligible||!write||active.parent_gid!==sale.id||active.paid!==paid||active.refunded!==refunded))
   return {status:'stale'};
  // Only the winner of this conditional update can submit the mutation.
  const [claim]=await patch(active,{state:approve?'processing':'rejected',supervisor:actor,reviewed_at:now()});
  if(!claim)return {status:'stale'};
  if(approve){
   try{
    const input={orderId:order.id,currency:'INR',notify:false,allowOverRefunding:false,note:'AEGIS sandbox '+claim.id,
     transactions:[{orderId:order.id,parentId:claim.parent_gid,kind:'REFUND',gateway:'bogus',amount:(claim.amount/100).toFixed(2)}]};
    const result=(await graphql(mutation,{input,key:claim.id})).refundCreate;
    if(confirmed(result.refund,claim)){
     await patch(claim,{state:'completed',receipt:result.refund.id,finished_at:now()});
     notice='Shopify confirmed the test refund. Refresh for updated totals.';
    }else if(result.refund===null&&result.userErrors?.length){
     await patch(claim,{state:'failed',finished_at:now()});
     notice='Shopify rejected this test refund. Review the order in Shopify.';
    }
   }catch{notice='Confirmation pending. Refresh to reconcile with Shopify.';}
  }
 }else if(body.action==='inspect'&&active?.state==='processing'){
  // A timeout is never permission to submit again. Reconcile by note and payment.
  const data=await graphql(`query Reconcile($id:ID!){order(id:$id){refunds(first:100){note ${receiptFields}}}}`,{id:order.id});
  for(const refund of data.order.refunds){
   if(refund.note==='AEGIS sandbox '+active.id&&confirmed(refund,active)){
    await patch(active,{state:'completed',receipt:refund.id,finished_at:now()});break;
   }
  }
 }else if(body.action!=='inspect')return {status:'invalid_request'};
 const history=(await rows()).map(r=>({id:r.id,state:r.state,amount:r.amount,created:r.created_at,
  requester:r.requester.slice(0,8),supervisor:r.supervisor?.slice(0,8),reviewed:r.reviewed_at,
  finished:r.finished_at,receipt:r.receipt?.split('/').pop(),current:r.paid===paid&&r.refunded===refunded&&r.parent_gid===sale?.id}));
 return {status:'sandbox',eligible,paid,refunded,write,history,notice,gateway:sale?.gateway==='bogus'?'Bogus Gateway':'Unsupported'};
}

'use strict';
const shopAccessMessages={
 scope:'The installed app lacks order access. Add read_orders to the active version and approve the update in Shopify.',
 protected:'Shopify requires protected customer data access for orders. In the Dev Dashboard, open app Settings → Access requests → Protected customer data.',
 restricted:'Order scope granted, but Shopify blocked the request. Check Protected customer data under app Settings → Access requests.',
 access_unknown:'Shopify denied access. Could not verify the installed scopes. Check read_orders and protected customer data access.',
 authorization:'Shopify authorization failed. Verify the domain, app installation and credentials.',
 configuration:'Check the .myshopify.com domain and app access.'
};
// Lookup sends only the order reference. Test refunds have a separate action.
function storeLookup(panel,apply){
 const allowed=team.active&&team.role!=='viewer';
 let version=0,timer,expire;
 const messages={
  disconnected:'Shopify is not connected. Use verified records or import a CSV.',
  missing:'No exact Shopify match. Check the reference and order access window.',
  invalid:'Use a Shopify order number without #. Payment tests are excluded.',
  ...shopAccessMessages,
  ambiguous:'Multiple possible matches. Check the order in Shopify.',
  test:'Test order excluded from refund checks.',
  currency:'Only INR order totals are supported.',
  inconsistent:'Payment totals need manual reconciliation.',
  unavailable:'Store lookup unavailable. Check Shopify before using manual values.'
 };
 const node=(tag,label)=>{const item=document.createElement(tag);item.textContent=label;return item;};
 function reset(){
  version++;clearTimeout(timer);clearTimeout(expire);
  panel.replaceChildren();panel.hidden=true;
 }
 function find(ref,delay=0){
  reset();
  if(!allowed||!validOrder(ref)||/^TEST-/i.test(ref))return;
  const seq=version;
  panel.hidden=false;
  panel.textContent='Checking Shopify…';
  timer=setTimeout(async()=>{
   let data;
   try{data=await team.lookup(ref);}catch{data={status:'unavailable'};}
   if(seq!==version)return;
   const retry=node('button','Refresh');
   retry.type='button';retry.onclick=()=>find(ref);
   panel.replaceChildren(node('strong','Shopify · '+ref),retry);
   if(data.status==='development'&&data.reference===ref){
    panel.append(node('p',data.sandbox&&team.sandbox?'Development store · Test payment':'Development store · Preview only'),
     node('p',[data.financial,data.fulfillment].filter(Boolean).join(' · ').replaceAll('_',' ')),
     node('p','Test receipts '+data.previewReceived+' · Test refunds '+data.previewRefunded),
     node('p','Test amounts stay separate from manual refund checks.'));
    if(data.sandbox&&team.sandbox&&typeof openSandbox==='function'){
     const open=node('button','Open test refund');
     open.type='button';open.onclick=()=>openSandbox(ref,()=>{if(seq===version)find(ref);});
     panel.append(open);
    }
    return;
   }
   if(data.status!=='found'||data.reference!==ref){
    panel.append(node('p',messages[data.status]||messages.unavailable));return;
   }
   const fmt=n=>(n/100).toLocaleString('en-IN',{style:'currency',currency:'INR'});
   const flags=[data.cancelled?'Cancelled':'',data.financial,data.fulfillment].filter(Boolean).join(' · ').replaceAll('_',' ');
   panel.append(node('p',flags),node('p','Received '+fmt(data.paid)+' · Refunded '+fmt(data.refunded)),
    node('p','Balance '+fmt(data.paid-data.refunded)+' · Checked '+new Date(data.checked).toLocaleTimeString()));
   if(data.paid<=data.refunded||data.cancelled){
    panel.append(node('p','Review the order manually. No automatic fill.'));return;
   }
   const use=node('button','Use amounts');
   use.type='button';
   use.onclick=()=>{
    if(version!==seq)return;
    apply(ref,(data.paid/100).toFixed(2),(data.refunded/100).toFixed(2));
    use.textContent='Amounts copied · verify identity and intent again';
    use.disabled=true;
   };
   panel.append(use);
   expire=setTimeout(()=>{if(seq===version){use.remove();panel.append(node('p','Refresh before copying these amounts.'));}},120000);
  },delay);
 }
 return {find,reset};
}

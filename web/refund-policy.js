'use strict';
const validOrder = id => /^[A-Za-z0-9][A-Za-z0-9_./-]{0,63}$/.test(id);
function parseAmount(value) {
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(value)) throw Error('Use up to 10 digits and two decimal places, without commas or currency symbols.');
  const [whole, fraction=''] = value.split('.');
  return Number(whole)*100 + Number(fraction.padEnd(2,'0'));
}

function readOrder(order,paid,refunded) {
  if (!validOrder(order)) throw Error('Use an order ID beginning with a letter or digit.');
  paid = parseAmount(paid);
  refunded = parseAmount(refunded);
  if (!paid || refunded > paid) throw Error('Enter a positive payment and check the amount already refunded.');
  return {order,paid,refunded};
}

function decide(r) {
  if (r.intent === 'no') return ['Withdrawn','Customer withdrew the request. Do not issue a refund.',
    'We understand that you have withdrawn the refund request.', 'आपने रिफ़ंड अनुरोध वापस ले लिया है।', 'Aapne refund request wapas le li hai.'];
  if (r.intent !== 'yes') return ['Confirm request','Confirm the order and requested amount with the customer.',
    'Please confirm that you want to request this refund.', 'कृपया पुष्टि करें कि आप यह रिफ़ंड चाहते हैं।', 'Please confirm karein ki aap yeh refund chahte hain.','CLARIFY'];
  if (!r.identity) return ['Verify identity','Follow your secure customer verification process before sharing account details.',
    'Please complete identity verification through our official support channel.', 'कृपया हमारे आधिकारिक सहायता चैनल पर अपनी पहचान सत्यापित करें।', 'Please official support channel par identity verify karein.','VERIFY'];
  if (r.requested > r.paid-r.refunded) return ['Over balance','Check previous refunds and reconcile the order. Do not issue this amount.',
    'This amount exceeds the remaining refundable balance. Please check your request.', 'यह राशि उपलब्ध रिफ़ंड से अधिक है। कृपया अनुरोध जाँचें।', 'Yeh amount remaining refundable balance se zyada hai. Please request check karein.'];
  if (r.requested > r.threshold && !r.supervisor) return ['Needs approval','The refund exceeds the approval limit. Obtain supervisor approval for this exact amount.',
    'Your request needs supervisor approval before it can proceed.', 'आपके अनुरोध के लिए पर्यवेक्षक की मंज़ूरी ज़रूरी है।', 'Aapki request ke liye supervisor approval zaroori hai.'];
  return ['Eligible for review','These checks passed. Confirm your full return policy and latest payment records before processing manually.',
    'Your request passed our initial checks. The refund still requires final review.', 'प्रारंभिक जाँच पूरी हुई। रिफ़ंड की अंतिम समीक्षा बाकी है।', 'Initial checks pass ho gaye hain. Refund ka final review abhi baaki hai.','EXECUTE'];
}

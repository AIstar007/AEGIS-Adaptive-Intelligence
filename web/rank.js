'use strict';
// Same character counts, IDF and L2 normalization as the training pipeline.
function rankRequest(message){
 const counts=new Map(),text=Array.from(message.toLowerCase().replace(/\s\s+/gu,' '));
 for(let n=2;n<=5;n++)for(let i=0;i+n<=text.length;i++){
  const gram=text.slice(i,i+n).join('');
  if(Object.hasOwn(selectorModel.weights,gram))counts.set(gram,1+(counts.get(gram)||0));
 }
 let length=0,dot=0;
 for(const [term,count] of counts){
  const [idf,weight]=selectorModel.weights[term],v=idf*count;
  length+=v*v;dot+=weight*v;
 }
 const score=selectorModel.bias+(length?dot/Math.sqrt(length):0);
 return {rank:Number(score>0),score};
}

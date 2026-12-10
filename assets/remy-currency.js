(function(){
 'use strict';
 let fx=null,started=false;
 const number=value=>new Intl.NumberFormat(undefined,{maximumFractionDigits:0}).format(value);
 function getEuroAmount(text){
  const clean=String(text||'').replace(/≈\s*EGP[\s\S]*$/i,'');
  const match=clean.match(/€\s*([\d,]+(?:\.\d+)?)/i)||clean.match(/([\d,]+(?:\.\d+)?)\s*EUR\b/i);
  if(!match)return null;const value=Number(match[1].replace(/,/g,''));return Number.isFinite(value)&&value>0?value:null;
 }
 function paint(root){
  if(!fx)return;
  const nodes=[];if(root?.matches?.('.price'))nodes.push(root);
  root?.querySelectorAll?.('.price')?.forEach(node=>nodes.push(node));
  nodes.forEach(node=>{
   node.querySelectorAll('.remy-egp-equivalent').forEach(old=>old.remove());
   const amount=getEuroAmount(node.textContent);if(amount===null)return;
   const line=document.createElement('span');line.className='remy-egp-equivalent';
   line.textContent='≈ EGP '+number(amount*fx.rate);
   line.title='Indicative conversion · 1 EUR = EGP '+fx.rate.toFixed(4)+' · Rate date: '+fx.updatedAt+' · Source: '+fx.source+' · Refresh: '+fx.updateMode;
   node.append(line);
  });
 }
 function addStyles(){if(document.getElementById('remy-fx-styles'))return;const style=document.createElement('style');style.id='remy-fx-styles';style.textContent='.remy-egp-equivalent{display:block;margin-top:5px;font:600 .82em/1.45 Arial,sans-serif;letter-spacing:.01em;color:#6e765c}.remy-fx-attribution{margin:12px auto 18px;max-width:1200px;padding:0 20px;color:#777367;font:11px/1.6 Arial,sans-serif;text-align:center}.remy-fx-attribution a{color:inherit;text-decoration:underline}';document.head.append(style)}
 async function init(){
  if(started)return;started=true;addStyles();
  try{const response=await fetch('/api/exchange-rate',{headers:{Accept:'application/json'},cache:'no-store'});if(!response.ok)throw new Error('rate unavailable');const data=await response.json();const rate=Number(data.rate);if(!Number.isFinite(rate)||rate<=0||!data.updatedAt)throw new Error('invalid rate');fx={rate,updatedAt:data.updatedAt,source:data.source||'Reference rate',updateMode:data.updateMode||'Provider schedule'};window.REMY_EUR_EGP_RATE=rate;window.REMY_EUR_EGP_META=data;window.dispatchEvent(new CustomEvent('remy:fx-ready',{detail:data}));paint(document);
   const footer=document.querySelector('footer');if(footer&&!document.getElementById('remy-fx-attribution')){const note=document.createElement('p');note.id='remy-fx-attribution';note.className='remy-fx-attribution';const a=document.createElement('a');a.href=data.sourceUrl||'https://frankfurter.dev/';a.target='_blank';a.rel='noopener noreferrer';a.textContent=data.source||'Exchange-rate source';note.append('EGP amounts are indicative conversions from EUR. Rate date: '+data.updatedAt+' · Refresh: '+(data.updateMode||'provider schedule')+' · ',a+'. Rates may differ from bank or cash-exchange quotes.');footer.prepend(note)}
  }catch(error){console.warn('REMY EGP price display is temporarily unavailable',error?.message||'')}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
 const observer=new MutationObserver(records=>{if(!fx)return;records.forEach(record=>{
  if(record.type==='characterData'&&record.target.parentElement){const price=record.target.parentElement.closest('.price');if(price)paint(price)}
  record.addedNodes.forEach(node=>{
   if(node.nodeType===1)paint(node);
   else if(node.nodeType===3&&record.target.nodeType===1&&record.target.matches('.price')&&!record.target.querySelector('.remy-egp-equivalent'))paint(record.target);
  });
 })});
 observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true});
})();

(function(){
 'use strict';
 let fx=null,loading=null,observer=null;
 const number=value=>new Intl.NumberFormat(undefined,{maximumFractionDigits:0}).format(value);
 function getEuroAmount(text){
  const clean=String(text||'').replace(/≈\\s*EGP[\\s\\S]*$/i,'');
  const match=clean.match(/€\\s*([\\d,]+(?:\\.\\d+)?)/i)||clean.match(/([\\d,]+(?:\\.\\d+)?)\\s*EUR\\b/i);
  if(!match)return null;
  const value=Number(match[1].replace(/,/g,''));
  return Number.isFinite(value)&&value>0?value:null;
 }
 function priceNodes(root){
  const nodes=new Set();
  if(root?.nodeType===1){
   const own=root.matches?.('.price')?root:null;
   const parent=root.closest?.('.price');
   if(own)nodes.add(own);
   if(parent)nodes.add(parent);
  }
  root?.querySelectorAll?.('.price')?.forEach(node=>nodes.add(node));
  return [...nodes];
 }
 function paint(root){
  if(!fx||!root)return;
  priceNodes(root).forEach(node=>{
   const existing=node.querySelector('.remy-egp-equivalent');
   const copy=node.cloneNode(true);
   copy.querySelectorAll('.remy-egp-equivalent').forEach(old=>old.remove());
   const amount=getEuroAmount(copy.textContent);
   if(amount===null){existing?.remove();return}
   const text='≈ EGP '+number(amount*fx.rate);
   const line=existing||document.createElement('span');
   line.className='remy-egp-equivalent';
   if(line.textContent!==text)line.textContent=text;
   const title='Indicative conversion · 1 EUR = EGP '+fx.rate.toFixed(4)+' · Rate date: '+fx.updatedAt+' · Source: '+fx.source+' · Refresh: '+fx.updateMode;
   if(line.title!==title)line.title=title;
   if(!existing)node.append(line);
  });
 }
 function addStyles(){
  if(document.getElementById('remy-fx-styles'))return;
  const style=document.createElement('style');
  style.id='remy-fx-styles';
  style.textContent='.remy-egp-equivalent{display:block!important;visibility:visible!important;margin-top:5px;font:600 .82em/1.45 Arial,sans-serif;letter-spacing:.01em;color:#6e765c}.remy-fx-attribution{margin:12px auto 18px;max-width:1200px;padding:0 20px;color:#777367;font:11px/1.6 Arial,sans-serif;text-align:center}.remy-fx-attribution a{color:inherit;text-decoration:underline}';
  document.head.append(style);
 }
 function addAttribution(data){
  const footer=document.querySelector('footer');
  if(!footer||document.getElementById('remy-fx-attribution'))return;
  const note=document.createElement('p');note.id='remy-fx-attribution';note.className='remy-fx-attribution';
  const a=document.createElement('a');a.href=data.sourceUrl||'https://frankfurter.dev/';a.target='_blank';a.rel='noopener noreferrer';a.textContent=data.source||'Exchange-rate source';
  note.append('EGP amounts are indicative conversions from EUR. Rate date: '+data.updatedAt+' · Refresh: '+(data.updateMode||'provider schedule')+' · ',a+'. Rates may differ from bank or cash-exchange quotes.');
  footer.prepend(note);
 }
 async function loadRate(){
  if(fx)return fx;
  if(loading)return loading;
  loading=(async()=>{
   let lastError=null;
   for(let attempt=0;attempt<3;attempt++){
    try{
     const response=await fetch('/api/exchange-rate',{headers:{Accept:'application/json'},cache:'no-store'});
     if(!response.ok)throw new Error('HTTP '+response.status);
     const data=await response.json(),rate=Number(data.rate);
     if(!Number.isFinite(rate)||rate<=0||!data.updatedAt)throw new Error('Invalid exchange-rate response');
     fx={rate,updatedAt:data.updatedAt,source:data.source||'Reference rate',updateMode:data.updateMode||'Provider schedule'};
     window.REMY_EUR_EGP_RATE=rate;window.REMY_EUR_EGP_META=data;
     window.dispatchEvent(new CustomEvent('remy:fx-ready',{detail:data}));
     paint(document);addAttribution(data);
     return fx;
    }catch(error){
     lastError=error;
     if(attempt<2)await new Promise(resolve=>setTimeout(resolve,400*(attempt+1)));
    }
   }
   console.warn('REMY EGP price display is temporarily unavailable',lastError?.message||'');
   return null;
  })();
  try{return await loading}finally{loading=null}
 }
 function startObserver(){
  if(observer||!document.documentElement)return;
  observer=new MutationObserver(records=>{
   if(!fx)return;
   records.forEach(record=>{
    const target=record.target.nodeType===1?record.target:record.target.parentElement;
    const nearest=target?.closest?.('.price');
    if(nearest)paint(nearest);
    record.addedNodes.forEach(node=>{if(node.nodeType===1)paint(node);else if(node.nodeType===3&&record.target.nodeType===1)paint(record.target)});
   });
  });
  observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true});
 }
 function init(){addStyles();startObserver();loadRate()}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
 window.addEventListener('online',()=>{if(!fx)loadRate()});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!fx)loadRate()});
})();

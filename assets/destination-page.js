(()=>{'use strict';
const root=document.querySelector('[data-destination-page]');
if(!root)return;
const slug=String(root.dataset.slug||'').trim().toLowerCase();
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const grid=document.getElementById('destinationTours');
const count=document.getElementById('destinationCount');
const status=document.getElementById('destinationStatus');
const fallback='/assets/remy-destination-og.jpg';
if(!grid||!count||!status)return;
const safeImage=value=>{
 const src=String(value||'').trim();
 if(/^https?:\/\//i.test(src)||(/^\/(?!\/)/.test(src)&&!/[\r\n]/.test(src)))return src;
 return fallback;
};
function card(t){
 const s=String(t.slug||t.id||'').trim();
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(s))return '';
 const name=String(t.name||'Experience');
 let images=[];try{images=Array.isArray(t.image_urls)?t.image_urls:JSON.parse(t.image_urls||'[]')}catch{}
 const img=safeImage(images[0]||t.image_url||fallback);
 const desc=String(t.description||'Discover this experience with REMY TRAVELS.');
 const rawPrice=t.price!==undefined&&t.price!==null?String(t.price).trim():'';
 const price=rawPrice?( /^€/.test(rawPrice)?esc(rawPrice):'€'+esc(rawPrice)):'Price on request';
 const duration=String(t.duration||'');
 const href='/tours/'+encodeURIComponent(s)+'/';
 return '<article class="tour-card"><a class="tour-image" href="'+href+'" aria-label="View '+esc(name)+'"><img src="'+esc(img)+'" alt="'+esc(name)+'" loading="lazy" decoding="async" onerror="this.onerror=null;this.src=\''+fallback+'\'"></a><div class="tour-body"><span class="tour-category">'+esc(t.category||'EXPERIENCE')+'</span><h2>'+esc(name)+'</h2><p>'+esc(desc)+'</p><div class="tour-meta"><strong>'+price+'</strong><span>'+esc(duration)+'</span></div><a class="tour-link" href="'+href+'">VIEW DETAILS <span aria-hidden="true">↗</span></a></div></article>';
}
async function load(){
 grid.setAttribute('aria-busy','true');
 count.textContent='Loading experiences…';
 status.textContent='Loading available experiences…';
 try{
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug))throw new Error('Invalid destination');
  const supportedDestinations=new Set(['cairo','sharm','dahab','hurghada','st-catherine','north-coast','jordan','jerusalem','lebanon','tour-packages']);
  if(!supportedDestinations.has(slug))throw new Error('Unknown destination');
  const [response,mapResponse]=await Promise.allSettled([
   fetch('/api/tours',{cache:'no-store'}),
   fetch('/destination-tour-map.json',{cache:'no-cache'})
  ]);
  if(response.status!=='fulfilled'||!response.value.ok)throw new Error('Live tour data unavailable');
  const result=await response.value.json();
  let assignments={};
  if(mapResponse.status==='fulfilled'&&mapResponse.value.ok){
   try{
    const mapData=await mapResponse.value.json();
    const allowed=new Set(Array.isArray(mapData.destinations)?mapData.destinations.filter(value=>supportedDestinations.has(value)):[]);
    if(mapData.assignments&&typeof mapData.assignments==='object'&&!Array.isArray(mapData.assignments)){
     assignments=Object.fromEntries(Object.entries(mapData.assignments).filter(([key,value])=>typeof key==='string'&&(value===null||(typeof value==='string'&&allowed.has(value)))).map(([key,value])=>[key,value||'']));
    }
   }catch(error){console.warn('REMY destination map unavailable; using live tour destinations',error)}
  }else console.warn('REMY destination map unavailable; using live tour destinations');
  const tours=Array.isArray(result.tours)?result.tours:[];
  const active=tours.filter(t=>t&&!/^test(?:[-_ ]|$)/i.test(String(t.slug||''))&&!/^test tour$/i.test(String(t.name||'')));
  const matches=active.filter(t=>{
   const tourSlug=String(t.slug||t.id||'').trim().toLowerCase();
   const liveDestination=String(t.destination||'').trim().toLowerCase();
   const mapped=liveDestination||assignments[tourSlug]||'';
   const destination=String(mapped||'').trim().toLowerCase();
   return destination===slug;
  });
  const cards=matches.map(card).filter(Boolean);
  grid.innerHTML=cards.join('');
  count.textContent=cards.length+' '+(cards.length===1?'experience':'experiences');
  status.textContent=cards.length?'Explore the available experiences below. Each one has its own page with full details.':'New experiences for this destination are being prepared. Contact our team to plan your journey.';
 }catch(e){
  grid.innerHTML='';
  count.textContent='';
  status.textContent='We could not load the live experiences right now. Please try again shortly or contact REMY TRAVELS.';
 }finally{
  grid.setAttribute('aria-busy','false');
 }
}
load();
})();
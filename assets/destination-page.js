(()=>{'use strict';
const root=document.querySelector('[data-destination-page]');
if(!root)return;
const slug=root.dataset.slug;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const grid=document.getElementById('destinationTours');
const count=document.getElementById('destinationCount');
const status=document.getElementById('destinationStatus');
const fallback='/assets/remy-destination-og.jpg';
function card(t){
 const s=String(t.slug||t.id||'');
 const name=String(t.name||'Experience');
 let images=[];try{images=Array.isArray(t.image_urls)?t.image_urls:JSON.parse(t.image_urls||'[]')}catch{}
 const img=images[0]||t.image_url||fallback;
 const desc=String(t.description||'Discover this experience with REMY TRAVELS.');
 const price=t.price!==undefined&&t.price!==null&&String(t.price).trim()!==''?'€'+esc(t.price):'Price on request';
 const duration=String(t.duration||'');
 return '<article class="tour-card"><a class="tour-image" href="/tours/'+encodeURIComponent(s)+'/" aria-label="View '+esc(name)+'"><img src="'+esc(img)+'" alt="'+esc(name)+'" loading="lazy" decoding="async" onerror="this.src=\''+fallback+'\';this.onerror=null"></a><div class="tour-body"><span class="tour-category">'+esc(t.category||'EXPERIENCE')+'</span><h2>'+esc(name)+'</h2><p>'+esc(desc)+'</p><div class="tour-meta"><strong>'+price+'</strong><span>'+esc(duration)+'</span></div><a class="tour-link" href="/tours/'+encodeURIComponent(s)+'/">VIEW DETAILS <span>↗</span></a></div></article>';
}
async function load(){
 try{
  const response=await fetch('/api/tours',{cache:'no-store'});
  if(!response.ok)throw new Error('Tours unavailable');
  const result=await response.json();
  const tours=Array.isArray(result.tours)?result.tours:[];
  const active=tours.filter(t=>!/^test(?:[-_ ]|$)/i.test(String(t.slug||''))&&!/^test tour$/i.test(String(t.name||'')));
  const matches=active.filter(t=>String(t.destination||'dahab').toLowerCase()===slug);
  grid.innerHTML=matches.map(card).join('');
  count.textContent=matches.length+' experiences';
  if(!matches.length)status.textContent='New experiences for this destination are being prepared. Contact our team to plan your journey.';
  else status.textContent='Explore the available experiences below. Each one has its own page with full details.';
 }catch(e){
  count.textContent='';
  status.textContent='We could not load the live experiences right now. Please try again shortly or contact REMY TRAVELS.';
 }
}
load();
})();
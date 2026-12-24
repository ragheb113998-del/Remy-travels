(()=>{'use strict';
document.querySelectorAll('[data-remy-gallery]').forEach(root=>{
 const category=root.dataset.remyGallery,grid=root.querySelector('[data-gallery-grid]'),more=root.querySelector('[data-gallery-more]'),count=root.querySelector('[data-gallery-count]'),box=root.querySelector('[data-gallery-lightbox]'),large=root.querySelector('[data-gallery-large]'),caption=root.querySelector('[data-gallery-caption]');
 const closeButton=root.querySelector('[data-gallery-close]'),previousButton=root.querySelector('[data-gallery-prev]'),nextButton=root.querySelector('[data-gallery-next]');
 let items=[],current=0,offset=0,hasMore=true,loading=false,lastTrigger=null,previousBodyOverflow='';const batch=12;
 const label=category==='review'?'Guest review':'Trip memory';
 function appendItems(list){
  const loadingMessage=grid.querySelector('.remy-gallery-loading');if(loadingMessage)loadingMessage.remove();
  list.forEach(item=>{
   const index=items.length;items.push(item);
   const button=document.createElement('button');button.type='button';button.className='remy-gallery-tile';button.setAttribute('aria-label','Open '+label+' photo '+(index+1));
   const img=document.createElement('img');img.loading='lazy';img.decoding='async';img.src=item.url;img.alt=label+' photo '+(index+1)+' shared with REMY TRAVELS';
   const tag=document.createElement('span');tag.className='remy-gallery-tag';tag.textContent=label;
   const fallback=document.createElement('span');fallback.className='remy-gallery-image-fallback';fallback.setAttribute('role','status');fallback.textContent='Photo preview unavailable';
   img.addEventListener('error',()=>{button.classList.add('is-image-unavailable');img.alt=label+' photo '+(index+1)+' could not be displayed'},{once:true});
   button.append(img,tag,fallback);button.addEventListener('click',()=>open(index,button));grid.append(button);
  });
  count.textContent=items.length?items.length+' '+(category==='review'?'reviews':'memories'):'Be the first to share a moment';
 }
 async function loadMore(){
  if(loading||!hasMore)return;loading=true;more.disabled=true;more.hidden=false;more.textContent='Loading…';
  try{const response=await fetch('/api/gallery?category='+category+'&offset='+offset+'&limit='+batch,{cache:'no-store'});if(!response.ok)throw Error('Gallery unavailable');const data=await response.json();const next=data.items||[];appendItems(next);offset+=next.length;hasMore=Boolean(data.has_more);more.hidden=!hasMore;more.textContent='View more'}
  catch{more.hidden=false;more.textContent='Try again'}
  finally{loading=false;more.disabled=false}
 }
 function open(i,trigger){current=i;lastTrigger=trigger;previousBodyOverflow=document.body.style.overflow;updateLightbox();box.hidden=false;document.body.style.overflow='hidden';closeButton.focus()}
 large.addEventListener('error',()=>box.classList.add('has-image-error'));
 function updateLightbox(){const item=items[current];if(!item)return;box.classList.remove('has-image-error');large.removeAttribute('src');large.alt=label+' photo '+(current+1)+' of '+items.length+' shared with REMY TRAVELS';caption.textContent=label+' · '+(current+1)+' / '+items.length;large.src=item.url}
 function close(){box.hidden=true;document.body.style.overflow=previousBodyOverflow;if(lastTrigger?.isConnected)lastTrigger.focus();lastTrigger=null}
 function move(step){if(!items.length)return;current=(current+step+items.length)%items.length;updateLightbox()}
 closeButton.addEventListener('click',close);previousButton.addEventListener('click',()=>move(-1));nextButton.addEventListener('click',()=>move(1));
 box.addEventListener('click',e=>{if(e.target===box)close()});
 document.addEventListener('keydown',e=>{
  if(box.hidden)return;
  if(e.key==='Escape'){e.preventDefault();close();return}
  if(e.key==='ArrowLeft'){e.preventDefault();move(-1);return}
  if(e.key==='ArrowRight'){e.preventDefault();move(1);return}
  if(e.key==='Tab'){
   const controls=[closeButton,previousButton,nextButton],first=controls[0],last=controls[controls.length-1];
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
  }
 });
 more.addEventListener('click',loadMore);
 // Do not fetch gallery records or create thumbnail nodes during the initial
 // page load. Start loading shortly before each gallery approaches the viewport.
 if('IntersectionObserver' in window){
  const galleryObserver=new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.isIntersecting)){
    galleryObserver.disconnect();
    loadMore();
   }
  },{rootMargin:'600px 0px'});
  galleryObserver.observe(root);
 }else{
  loadMore();
 }
});
})();
(function(){
 const slug=location.pathname.split('/').filter(Boolean).pop();if(!slug)return;
 const safeImages=value=>{try{return Array.isArray(value)?value:JSON.parse(value||'[]')}catch{return []}};
 async function sync(){
  try{
   const response=await fetch('/api/tours',{cache:'no-store'});if(!response.ok)return;
   const data=await response.json();const tour=(data.tours||[]).find(item=>item.slug===slug);if(!tour)return;
   const title=document.querySelector('.hero h1');if(title&&tour.name){title.textContent=tour.name;document.title=tour.name+' | REMY TRAVELS';}
   const intro=document.querySelector('.hero>p');if(intro&&tour.description)intro.textContent=tour.description;
   const price=document.querySelector('.hero .price');if(price)price.textContent='Price: '+(tour.price||'On request')+' · Duration: '+(tour.duration||'Flexible');
   const images=safeImages(tour.image_urls);const hero=document.querySelector('.hero img.photo');
   if(hero&&images[0]){hero.src=images[0];hero.alt=(tour.name||'REMY TRAVELS experience')+' in South Sinai, Egypt';}
   if(images.length>1){
    let gallery=document.getElementById('remy-live-gallery');
    if(!gallery){gallery=document.createElement('div');gallery.id='remy-live-gallery';gallery.className='media-gallery';const anchor=document.querySelector('.content');if(anchor)anchor.before(gallery);else document.querySelector('main')?.append(gallery);}
    gallery.replaceChildren();images.slice(1,12).forEach((src,index)=>{const img=document.createElement('img');img.src=src;img.alt=(tour.name||'Tour')+' — photo '+(index+2);img.loading='lazy';gallery.append(img);});
   }
   if(tour.video_url){
    let section=document.getElementById('remy-live-video');if(!section){section=document.createElement('section');section.id='remy-live-video';section.className='panel';section.innerHTML='<h2>Experience video</h2>';document.querySelector('main')?.append(section);}
    const previous=section.querySelector('video,iframe,a');if(previous)previous.remove();let node=null;const url=String(tour.video_url);
    if(/^https:\/\/www\.instagram\.com\/(reel|reels|p|tv)\/[A-Za-z0-9_-]+\/?$/i.test(url)){node=document.createElement('a');node.href=url;node.target='_blank';node.rel='noopener';node.textContent='Watch the Instagram video';}
    else if(/^\/api\/media\//.test(url)){node=document.createElement('video');node.src=url;node.controls=true;node.playsInline=true;node.preload='metadata';node.style.cssText='width:100%;max-height:520px;background:#17231d';}
    if(node)section.append(node);
   }
   const description=document.querySelector('meta[name="description"]');if(description&&tour.description)description.content=tour.description;
   const ogTitle=document.querySelector('meta[property="og:title"]');if(ogTitle&&tour.name)ogTitle.content=tour.name+' | REMY TRAVELS';
   const ogDescription=document.querySelector('meta[property="og:description"]');if(ogDescription&&tour.description)ogDescription.content=tour.description;
   const ogImage=document.querySelector('meta[property="og:image"]');if(ogImage&&images[0])ogImage.content=images[0];
  }catch(error){console.warn('REMY live tour sync unavailable',error);}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',sync,{once:true});else sync();
})();
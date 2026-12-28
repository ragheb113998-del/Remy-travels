(function(){
 'use strict';
 (function loadRemyCurrencyDisplay(){if(document.querySelector('script[src*="/assets/remy-currency.js"]'))return;const script=document.createElement('script');script.src='/assets/remy-currency.js?v=2';script.defer=true;document.head.append(script)})();

 const slug=location.pathname.split('/').filter(Boolean).pop();
 if(!slug)return;
 let activeTour=null;
 let destinationAssignments={};
 const destinationFor=tour=>{const value=String(tour?.destination||'').trim().toLowerCase();if(value)return value;const key=String(tour?.slug||'').trim().toLowerCase();return Object.prototype.hasOwnProperty.call(destinationAssignments,key)?String(destinationAssignments[key]||''):''};
 const fallbackDestinationNames={cairo:'Cairo',sharm:'Sharm El Sheikh',dahab:'Dahab',hurghada:'Hurghada','st-catherine':'St. Catherine','north-coast':'North Coast',jordan:'Jordan',jerusalem:'Jerusalem',lebanon:'Lebanon','tour-packages':'Tour Packages'};
 function renderRelatedExperiences(tour,allTours){
  const section=document.querySelector('main .content section[aria-labelledby="more-experiences"]');
  const list=section?.querySelector('nav[aria-label="Related tours"] ul');
  if(!section||!list||!tour||!Array.isArray(allTours))return;
  const destination=destinationFor(tour);
  const category=String(tour.category||'').trim().toLowerCase();
  const related=allTours.filter(item=>item&&item.slug&&item.slug!==tour.slug&&item.active!==false&&Number(item.active)!==0)
   .map(item=>({item,score:(destination&&destinationFor(item)===destination?4:0)+(category&&String(item.category||'').trim().toLowerCase()===category?2:0)}))
   .filter(entry=>entry.score>0)
   .sort((a,b)=>b.score-a.score||String(a.item.name||'').localeCompare(String(b.item.name||'')))
   .slice(0,6);
  if(!related.length){
   const currentPath=location.pathname.replace(/\/+$/,'/')||'/';
   list.querySelectorAll('a[href]').forEach(link=>{
    try{const linkPath=new URL(link.href,location.origin).pathname.replace(/\/+$/,'/')||'/';if(linkPath===currentPath)link.closest('li')?.remove()}catch(error){/* Keep an unparseable fallback link unchanged. */}
   });
   return;
  }
  const configured=Array.isArray(window.REMY_DESTINATIONS)?window.REMY_DESTINATIONS.find(item=>String(item.slug)===destination):null;
  const destinationName=String(configured?.name||fallbackDestinationNames[destination]||'your next destination');
  const heading=section.querySelector('h2');
  if(heading)heading.textContent=destination==='tour-packages'?'Explore more curated journeys':'Explore more experiences in '+destinationName;
  const intro=section.querySelector('p');
  if(intro)intro.textContent='Continue exploring with other REMY experiences selected from the same destination and travel interests.';
  const fragment=document.createDocumentFragment();
  related.forEach(({item})=>{
   const li=document.createElement('li'),link=document.createElement('a');
   link.href='/tours/'+encodeURIComponent(String(item.slug))+'/';
   link.textContent=String(item.name||'Explore this experience');
   li.append(link);fragment.append(li);
  });
  list.replaceChildren(fragment);
 }
 function renderTourBreadcrumb(tour){
  const crumb=document.querySelector('.crumb');if(!crumb||!tour)return;
  const destinationSlug=destinationFor(tour);
  const configured=Array.isArray(window.REMY_DESTINATIONS)?window.REMY_DESTINATIONS.find(item=>String(item.slug)===destinationSlug):null;
  const destinationName=String(configured?.name||fallbackDestinationNames[destinationSlug]||'Explore experiences');
  const destinationUrl=new URL('/',location.origin);if(destinationSlug)destinationUrl.searchParams.set('destination',destinationSlug);destinationUrl.hash='tours';
  const home=document.createElement('a');home.href='/';home.textContent='Home';
  const destination=document.createElement('a');destination.href=destinationUrl.pathname+destinationUrl.search+destinationUrl.hash;destination.textContent=destinationName;
  crumb.setAttribute('aria-label','Breadcrumb');crumb.replaceChildren(home,document.createTextNode(' / '),destination,document.createTextNode(' / '+String(tour.name||'Experience')));
  document.querySelectorAll('script[type="application/ld+json"]').forEach(node=>{
   try{
    const data=JSON.parse(node.textContent);const graph=Array.isArray(data['@graph'])?data['@graph']:[data];
    const breadcrumb=graph.find(item=>item&&item['@type']==='BreadcrumbList'&&Array.isArray(item.itemListElement));
    if(!breadcrumb)return;
    const items=breadcrumb.itemListElement;
    if(items[1]){items[1].name=destinationName;items[1].item=destinationUrl.href}
    if(items[2]){items[2].name=String(tour.name||'Experience');items[2].item=location.href.split('#')[0]}
    node.textContent=JSON.stringify(data);
   }catch(error){console.warn('REMY breadcrumb structured data update skipped',error)}
  });
 }
 const safeImages=value=>{try{return Array.isArray(value)?value:JSON.parse(value||'[]')}catch{return []}};
 const absolute=url=>{try{return new URL(url,location.origin).href}catch{return ''}};
 function addGalleryStyles(){
  if(document.getElementById('remy-tour-gallery-styles'))return;
  const style=document.createElement('style');style.id='remy-tour-gallery-styles';
  style.textContent=`
   .remy-photo-note{margin:8px 0 14px;color:#777367;font:11px/1.5 Arial,sans-serif;letter-spacing:.02em}.remy-gallery{display:grid;grid-template-columns:1.45fr 1fr 1fr;grid-template-rows:auto repeat(2,clamp(130px,18vw,220px));grid-auto-rows:clamp(130px,18vw,220px);gap:10px;margin:12px 0 34px}.remy-gallery-heading{grid-column:1/-1;min-width:0;padding:12px 0 8px}.remy-gallery-kicker{margin:0 0 7px;color:#a17a3a;font:700 9px/1.4 Arial,sans-serif;letter-spacing:.2em}.remy-gallery-heading h2{margin:0 0 7px;color:#123b3b;font:500 clamp(26px,3.2vw,38px)/1.15 Georgia,serif;letter-spacing:-.025em}.remy-gallery-heading>p:last-child{margin:0;color:#68736c;font:13px/1.7 Arial,sans-serif;max-width:580px}.remy-gallery button:first-of-type{grid-row:span 2}
   .remy-gallery button{display:block;position:relative;width:100%;height:100%;min-height:0;padding:0;border:0;overflow:hidden;background:#ded6c7;cursor:zoom-in}
   .remy-gallery button:first-child{grid-row:span 2}
   .remy-gallery img{display:block;width:100%;height:100%;object-fit:cover;transition:transform .55s ease}
   .remy-gallery button:hover img,.remy-gallery button:focus-visible img{transform:scale(1.045)}
   .remy-gallery button:focus-visible{outline:3px solid #b9955e;outline-offset:3px}
   .remy-gallery .remy-gallery-count{position:absolute;right:10px;bottom:10px;padding:7px 10px;background:#17231de8;color:#fff;font:600 10px/1.2 Arial,sans-serif;letter-spacing:.08em}
   .remy-gallery-dialog{width:min(1100px,94vw);max-width:none;max-height:92vh;padding:12px;border:1px solid #b9955e;background:#17231d;color:#fff}
   .remy-gallery-dialog::backdrop{background:#101611e8}
   .remy-gallery-dialog img{display:block;max-width:100%;max-height:78vh;width:auto;height:auto;margin:auto;object-fit:contain}
   .remy-gallery-dialog .remy-gallery-close{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px}
   .remy-gallery-dialog .remy-gallery-controls{display:flex;align-items:center;gap:7px}
   .remy-gallery-dialog button{border:1px solid #b9955e;background:transparent;color:#fff;padding:9px 13px;cursor:pointer;font:600 11px Arial,sans-serif}
   .remy-gallery-dialog button:hover,.remy-gallery-dialog button:focus-visible{background:#b9955e;color:#17231d;outline:2px solid #f2dfbd;outline-offset:2px}
   .remy-gallery-dialog button:disabled{opacity:.35;cursor:not-allowed}
   .remy-gallery-dialog .remy-gallery-count-label{min-width:66px;text-align:center;font:11px/1.3 Arial,sans-serif;color:#e8dfcf;font-variant-numeric:tabular-nums}
   .remy-gallery-dialog p{margin:8px 0 0;text-align:center;font:12px/1.5 Arial,sans-serif;color:#e8dfcf}
   @media(max-width:520px){.remy-gallery-dialog{padding:8px}.remy-gallery-dialog .remy-gallery-close{gap:6px}.remy-gallery-dialog button{padding:9px 10px}.remy-gallery-dialog .remy-gallery-count-label{min-width:48px}}
   @media(max-width:650px){.remy-gallery{grid-template-columns:1fr 1fr;grid-template-rows:auto repeat(2,150px);grid-auto-rows:150px;gap:7px}.remy-gallery-heading{padding:8px 0 5px}.remy-gallery-heading h2{font-size:27px}.remy-gallery-heading>p:last-child{font-size:12px}.remy-gallery button:first-of-type{grid-row:span 2}.remy-gallery button:nth-of-type(n+6){display:none}}
   @media(prefers-reduced-motion:reduce){.remy-gallery img{transition:none}}
  `;
  document.head.append(style);
 }
 function addBookingConfirmationNote(){
  const booking=document.querySelector('main .booking-options');if(!booking||booking.nextElementSibling?.classList.contains('remy-booking-confirmation-note'))return;
  const note=document.createElement('aside');note.className='remy-booking-confirmation-note';note.setAttribute('aria-label','Booking request confirmation information');
  const title=document.createElement('strong');title.textContent='A request is not a confirmed booking';
  const copy=document.createElement('p');copy.textContent='Our team will check your chosen date, availability, pickup details and final inclusions, then contact you with confirmation. Please wait for our confirmation before making travel arrangements.';
  note.append(title,copy);booking.insertAdjacentElement('afterend',note);
 }
 function buildDetailNavigation(){
  const main=document.querySelector('main');const crumb=main?.querySelector('.crumb');if(!main||!crumb)return;
  main.querySelector('.remy-detail-nav')?.remove();
  const targets=[
   {id:'remy-detail-overview',label:'Overview',node:main.querySelector('.hero')},
   {id:'remy-detail-booking',label:'Booking options',node:main.querySelector('.booking-options')},
   {id:'remy-detail-experience',label:'About',node:main.querySelector('.content')},
   {id:'remy-detail-gallery',label:'Photos & video',node:main.querySelector('.remy-gallery,.media-section,.media-gallery,.remy-tour-video')},
   {id:'remy-detail-plan',label:'Itinerary',node:main.querySelector('.editorial-field-notes')},
   {id:'remy-detail-guide',label:'Field guide & FAQs',node:main.querySelector('.tour-editorial-guide')}
  ].filter(item=>item.node);
  if(targets.length<2)return;
  targets.forEach(item=>{if(!item.node.id)item.node.id=item.id;else item.id=item.node.id});
  const nav=document.createElement('nav');nav.className='remy-detail-nav';nav.setAttribute('aria-label','On this experience page');
  const label=document.createElement('span');label.className='remy-detail-nav-label';label.textContent='EXPLORE THIS EXPERIENCE';
  const list=document.createElement('div');list.className='remy-detail-nav-links';
  const links=[];
  targets.forEach(item=>{
   const link=document.createElement('a');link.href='#'+item.id;link.textContent=item.label;link.dataset.target=item.id;
   link.addEventListener('click',event=>{event.preventDefault();item.node.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});history.replaceState(null,'','#'+item.id)});
   list.append(link);links.push(link);
  });
  nav.append(label,list);crumb.insertAdjacentElement('afterend',nav);
  if('IntersectionObserver' in window){
   const observer=new IntersectionObserver(entries=>{const visible=entries.filter(entry=>entry.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];if(!visible)return;links.forEach(link=>{const active=link.dataset.target===visible.target.id;link.classList.toggle('is-active',active);if(active)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current')})},{rootMargin:'-20% 0px -65% 0px',threshold:[0,.15,.4]});
   targets.forEach(item=>observer.observe(item.node));
  }
 }
 function updateStructuredData(tour,images){
  const node=document.querySelector('script[type="application/ld+json"]');if(!node)return;
  try{
   const data=JSON.parse(node.textContent);data.name=tour.name||data.name;data.description=tour.description||data.description;
   data.image=images.length?images.map(absolute):data.image;
   data.url=location.href.split('#')[0];node.textContent=JSON.stringify(data);
  }catch(error){console.warn('REMY structured data update skipped',error)}
 }
 function optimizedImage(src,width){
  try{
   const url=new URL(src,location.origin);
   if(url.hostname.endsWith('pexels.com')){
    url.searchParams.set('auto','compress');url.searchParams.set('cs','tinysrgb');
    url.searchParams.set('w',String(width));url.searchParams.set('q',width>1200?'78':'72');
   }else if(url.hostname==='commons.wikimedia.org'&&url.pathname.includes('/Special:FilePath/')){
    url.searchParams.set('width',String(width));
   }
   else if(url.hostname==='images.unsplash.com'){
    url.searchParams.set('auto','format');url.searchParams.set('fit','crop');url.searchParams.set('w',String(width));url.searchParams.set('q','72');
   }
   return url.href;
  }catch{return src}
 }
 function buildGallery(tour,images){
  const existing=document.querySelector('.media-section,.media-gallery,#remy-live-gallery');
  if(existing)existing.remove();
  if(images.length<2)return;
  addGalleryStyles();
  const hero=document.querySelector('main .hero');
  const gallery=document.createElement('section');gallery.className='remy-gallery';gallery.setAttribute('aria-label',(tour.name||'Tour')+' photo gallery');
  const galleryHeading=document.createElement('header');galleryHeading.className='remy-gallery-heading';
  const galleryKicker=document.createElement('p');galleryKicker.className='remy-gallery-kicker';galleryKicker.textContent='THE JOURNEY IN PICTURES';
  const galleryTitle=document.createElement('h2');galleryTitle.textContent='A closer look at the experience';
  const galleryIntro=document.createElement('p');galleryIntro.textContent='Explore the scenery and moments captured across this REMY TRAVELS experience.';
  galleryHeading.append(galleryKicker,galleryTitle,galleryIntro);gallery.append(galleryHeading);
  const viewerImages=images.slice(0,12);
  const galleryImages=viewerImages.slice(1);
  const dialog=document.createElement('dialog');dialog.className='remy-gallery-dialog';dialog.setAttribute('aria-label','Tour photo viewer');
  const top=document.createElement('div');top.className='remy-gallery-close';
  const counter=document.createElement('span');counter.textContent='REMY TRAVELS · PHOTO GALLERY';
  const controls=document.createElement('div');controls.className='remy-gallery-controls';
  const previous=document.createElement('button');previous.type='button';previous.textContent='←';previous.setAttribute('aria-label','Previous photo');
  const countLabel=document.createElement('span');countLabel.className='remy-gallery-count-label';countLabel.setAttribute('aria-live','polite');
  const next=document.createElement('button');next.type='button';next.textContent='→';next.setAttribute('aria-label','Next photo');
  const close=document.createElement('button');close.type='button';close.textContent='Close';close.addEventListener('click',()=>dialog.close());
  controls.append(previous,countLabel,next,close);top.append(counter,controls);
  const full=document.createElement('img');full.alt='';full.decoding='async';
  const caption=document.createElement('p');caption.setAttribute('aria-live','polite');
  dialog.append(top,full,caption);document.body.append(dialog);
  let activeIndex=0,lastTrigger=null;
  function showPhoto(index){
   if(!viewerImages.length)return;
   activeIndex=(index+viewerImages.length)%viewerImages.length;
   const src=viewerImages[activeIndex];full.src=optimizedImage(src,1600);full.alt=(tour.name||'REMY TRAVELS tour')+' — photo '+(activeIndex+1);
   full.loading='eager';full.decoding='async';caption.textContent='Loading photo…';countLabel.textContent=(activeIndex+1)+' / '+viewerImages.length;
   previous.disabled=viewerImages.length<2;next.disabled=viewerImages.length<2;
  }
  full.addEventListener('load',()=>{caption.textContent='Photo '+(activeIndex+1)+' of '+viewerImages.length});
  full.addEventListener('error',()=>{caption.textContent='This photo is temporarily unavailable. You can continue to the next photo.'});
  function openPhoto(index,trigger){
   lastTrigger=trigger||null;showPhoto(index);
   if(typeof dialog.showModal==='function')dialog.showModal();else window.open(viewerImages[activeIndex],'_blank','noopener');
  }
  previous.addEventListener('click',()=>showPhoto(activeIndex-1));
  next.addEventListener('click',()=>showPhoto(activeIndex+1));
  dialog.addEventListener('keydown',event=>{
   if(event.key==='ArrowLeft'){event.preventDefault();showPhoto(activeIndex-1)}
   if(event.key==='ArrowRight'){event.preventDefault();showPhoto(activeIndex+1)}
  });
  dialog.addEventListener('close',()=>{if(lastTrigger&&lastTrigger.isConnected)lastTrigger.focus();lastTrigger=null});
  let touchStartX=0;
  full.addEventListener('touchstart',event=>{touchStartX=event.changedTouches[0]?.clientX||0},{passive:true});
  full.addEventListener('touchend',event=>{const delta=(event.changedTouches[0]?.clientX||0)-touchStartX;if(Math.abs(delta)>48)showPhoto(activeIndex+(delta<0?1:-1))},{passive:true});
  const cover=hero&&hero.querySelector('.photo');
  if(cover&&!cover.dataset.remyGalleryBound){
   cover.dataset.remyGalleryBound='true';cover.tabIndex=0;cover.setAttribute('role','button');
   cover.setAttribute('aria-label','Open photo gallery, photo 1 of '+viewerImages.length);
   cover.style.cursor='zoom-in';
   cover.addEventListener('click',()=>openPhoto(0,cover));
   cover.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openPhoto(0,cover)}});
  }
  galleryImages.forEach((src,index)=>{
   const photoNumber=index+2;
   const button=document.createElement('button');button.type='button';button.setAttribute('aria-label','Open photo '+photoNumber+' of '+viewerImages.length);
   const img=document.createElement('img');img.src=optimizedImage(src,640);img.alt=(tour.name||'REMY TRAVELS tour')+' — gallery photo '+photoNumber;img.loading='lazy';img.decoding='async';img.fetchPriority='low';img.width=640;img.height=420;
   button.append(img);
   if(index===3){const count=document.createElement('span');count.className='remy-gallery-count';count.textContent='VIEW ALL '+viewerImages.length+' PHOTOS';button.append(count)}
   button.addEventListener('click',()=>openPhoto(index+1,button));
   gallery.append(button);
  });
  if(hero)hero.insertAdjacentElement('afterend',gallery);else document.querySelector('main')?.append(gallery);
 }
 function buildVideo(tour,images){
  const old=document.querySelector('.remy-tour-video');if(old)old.remove();
  const raw=String(tour.video_url||'').trim();if(!raw||Number(tour.video_enabled)===0)return;
  let url;try{url=new URL(raw,location.origin)}catch{return}
  const localMedia=url.origin===location.origin&&url.pathname.startsWith('/api/media/');
  if(url.protocol!=='https:'&&!localMedia)return;
  const host=url.hostname.toLowerCase();
  const youtubeHost=host==='youtube.com'||host.endsWith('.youtube.com')||host==='youtu.be';
  const vimeoHost=host==='vimeo.com'||host.endsWith('.vimeo.com');
  const section=document.createElement('section');section.className='remy-tour-video';section.style.cssText='max-width:1100px;margin:34px auto;padding:0 20px';
  const title=document.createElement('h2');title.textContent='A closer look';title.style.cssText='font:500 clamp(24px,3vw,36px) Georgia,serif;color:inherit;margin:0 0 14px';
  const frame=document.createElement('div');frame.style.cssText='position:relative;overflow:hidden;background:#17231d;aspect-ratio:16/9;border-radius:8px';
  if(youtubeHost){
   let id=url.hostname==='youtu.be'?url.pathname.slice(1):url.searchParams.get('v');if(url.pathname.startsWith('/embed/'))id=url.pathname.split('/')[2];
   if(!id)return;const iframe=document.createElement('iframe');iframe.src='https://www.youtube-nocookie.com/embed/'+encodeURIComponent(id);iframe.title=(tour.name||'REMY TRAVELS')+' video';iframe.loading='lazy';iframe.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';iframe.allowFullscreen=true;iframe.style.cssText='width:100%;height:100%;border:0;position:absolute;inset:0';frame.append(iframe);
  }else if(vimeoHost){
   const id=url.pathname.split('/').filter(Boolean).pop();if(!/^\d+$/.test(id||''))return;const iframe=document.createElement('iframe');iframe.src='https://player.vimeo.com/video/'+id;iframe.title=(tour.name||'REMY TRAVELS')+' video';iframe.loading='lazy';iframe.allow='autoplay; fullscreen; picture-in-picture';iframe.allowFullscreen=true;iframe.style.cssText='width:100%;height:100%;border:0;position:absolute;inset:0';frame.append(iframe);
  }else if(url.pathname.startsWith('/api/media/')||/\.(mp4|webm|mov)(\?|$)/i.test(url.href)){
   const poster=images[0]?optimizedImage(images[0],1100):'';
   const launch=document.createElement('button');launch.type='button';launch.className='remy-video-poster';launch.setAttribute('aria-label','Play '+(tour.name||'tour')+' video');
   if(poster)launch.style.backgroundImage='linear-gradient(180deg,transparent 38%,rgba(8,17,15,.48)),url("'+poster.replace(/["\\\\]/g,'')+'")';
   const play=document.createElement('span');play.className='remy-video-play';play.setAttribute('aria-hidden','true');play.textContent='▶';
   const label=document.createElement('span');label.className='remy-video-play-label';label.textContent='PLAY FILM';
   launch.append(play,label);
   launch.addEventListener('click',()=>{
    const video=document.createElement('video');video.src=url.href;video.controls=true;video.playsInline=true;video.preload='metadata';if(poster)video.poster=poster;
    video.style.cssText='width:100%;height:100%;object-fit:contain';frame.replaceChildren(video);
    const attempt=video.play();if(attempt&&typeof attempt.catch==='function')attempt.catch(()=>{video.controls=true});
   },{once:true});
   frame.append(launch);
  }else{
   const link=document.createElement('a');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Watch the experience video ↗';link.style.cssText='display:grid;place-items:center;width:100%;height:100%;color:#f5ead7;text-decoration:none;font:600 14px Arial,sans-serif';frame.append(link);
  }
  section.append(title,frame);const gallery=document.querySelector('.remy-gallery');const hero=document.querySelector('main .hero');if(gallery)gallery.insertAdjacentElement('afterend',section);else if(hero)hero.insertAdjacentElement('afterend',section);else document.querySelector('main')?.append(section);
 }

 function loadEditorialContent(){
  if(window.REMY_TOUR_DETAILS)return Promise.resolve();
  return new Promise(resolve=>{
   const s=document.createElement('script');s.src='/tour-content.js?v=20261211-editorial';s.defer=true;s.onload=resolve;s.onerror=resolve;document.head.append(s);
  });
 }
 function editorialItemsForHeading(pattern){
  for(const panel of document.querySelectorAll('main .panel')){
   const heads=[...panel.querySelectorAll('h2,h3,h4')];
   for(const h of heads){
    if(!pattern.test((h.textContent||'').trim()))continue;
    const parts=[];let n=h.nextElementSibling;
    while(n&&!/^(H2|H3|H4)$/.test(n.tagName)){
     if(n.matches('ul,ol'))parts.push(...[...n.querySelectorAll('li')].map(x=>x.textContent.trim()));
     else if(n.matches('p'))parts.push(n.textContent.trim());
     n=n.nextElementSibling;
    }
    const value=parts.filter(Boolean).filter(x=>!/contact us for confirmed|details are confirmed/i.test(x));
    if(value.length)return value;
   }
  }
  return [];
 }
 function editorialTextForHeading(pattern){return editorialItemsForHeading(pattern).join(' ');}
 function buildTourEditorialGuide(tour){
  const old=document.getElementById('remy-tour-editorial-guide');if(old)old.remove();
  const main=document.querySelector('main');if(!main)return;
  const d=(window.REMY_TOUR_DETAILS||{})[slug]||{};
  const category=String(tour.category||'Travel experience');
  const destination=String(d.en||tour.description||'The experience focuses on the places and activities named in the tour title.');
  const highlights=String(d.h||'').split(/\s*;\s*/).filter(Boolean);
  function classifyHighlight(item){
   const v=item.toLowerCase();
   if(/reserve|protected area/.test(v))return ['Protected natural area','Its value is the natural setting and the conservation context; access rules and permitted activities apply.'];
   if(/temple|pyramid|sphinx|museum|monastery|fortress|citadel|heritage|historic/.test(v))return ['Cultural or historical landmark','It adds historical or cultural context to the journey; opening hours and access determine the visit.'];
   if(/reef|snorkel|diving|blue hole|lagoon|island|beach|bay|coast|sea/.test(v)||/sea|snorkel|yacht|marine/.test(category.toLowerCase()))return ['Marine or coastal setting','It offers a Red Sea or coastal perspective; sea conditions, visibility and safety guidance shape the experience.'];
   if(/wadi|canyon|mountain|desert|oasis|waterfall|valley|rock|stone|landscape|salt lake/.test(v))return ['Natural landscape or geological setting','It contributes the landscape character of the route; access, weather and the guide’s route plan shape the stop.'];
   if(/bedouin|traditional|village|market|craft|dinner|music|cafe|culture/.test(v))return ['Local culture and hospitality','It adds a local cultural or hospitality element; the programme can vary by date and provider.'];
   if(/horse|camel|quad|buggy|safari|cruise|boat|ride|transfer/.test(v))return ['Guided activity or travel experience','It is an activity or service element of the trip; operator requirements and suitability are confirmed before booking.'];
   return ['Named tour highlight','It is a named part of the published experience; the exact stop and time allocated are confirmed for your date.'];
  }
  const placeGuide=highlights.map(item=>{const c=classifyHighlight(item);return item+' — '+c[0]+'. '+c[1]});

  const includedItems=editorialItemsForHeading(/what is included|included in/i);
  const excludedItems=editorialItemsForHeading(/not included|excluded/i);
  const included=includedItems.join(' ');
  const excluded=excludedItems.join(' ');
  const planning=editorialTextForHeading(/planning\b|itinerary\b/i);
  const price=String(tour.price||'On request'),duration=String(tour.duration||'To be confirmed');
  const why=({
   'Sea & snorkeling':'A sea-focused experience gives you time to enjoy the Red Sea coast and its named stops, with water activities shaped by conditions and your comfort.',
   'Mountain adventure':'A mountain journey offers a different perspective on South Sinai. Understanding the route, physical demands, weather and local access is part of choosing it well.',
   'Ancient Egypt':'This journey connects you with major places in Egypt’s ancient heritage. The value lies in seeing the named sites with context, subject to opening times and the confirmed ticket package.',
   'Jordan · Request only':'A cross-border cultural journey needs careful coordination. Travel documents, border arrangements, boat connections and entry conditions must be confirmed before booking.',
   'Airport Transfers':'A pre-arranged transfer makes the journey between pickup and destination clearer. Vehicle size, luggage capacity, waiting time and route should be agreed in advance.',
   'Hotels, Apartments & Chalets':'A suitable stay depends on dates, location, guest count, room type and facilities. The exact property and terms are confirmed before payment.',
   'Private Custom Tour':'A private itinerary lets the route, pace and pickup arrangements be shaped around your group rather than a fixed shared schedule.'
  })[category]||'This experience is valuable when its setting and activity match what you want from your trip. The category and destination guide explain its focus; final access and operating details are confirmed for your date.';
  const faq=[
   ['Which places or activities are part of this experience?',destination+' The exact stop order and access-dependent locations are confirmed for your selected date.'],
   ['What is included in the price?',included||'The public summary describes the current package. We will send a booking-specific list of included transport, guide, tickets, meals, equipment and other services before you commit.'],
   ['What is not included?',excluded||'Anything not explicitly named in your written booking confirmation should be treated as not included. Optional extras and personal spending are not assumed to be covered.'],
   ['Is the displayed price per person?', 'The current published price is '+price+'. The written offer confirms whether it is per person, per vehicle, per room or a starting rate, and states the final total for your group.'],
   ['How long does the experience take?','The published duration is '+duration+'. Exact pickup, stop times and expected return are confirmed for your date; weather, access rules and provider operations may affect the schedule.'],
   ['Can you confirm suitability and practical requirements?','Please share children’s ages and any mobility, swimming or health considerations before booking. We will check the specific activity and provider requirements.'],
   ['When is my reservation confirmed?','A booking request is not yet a confirmed reservation. We confirm availability, pickup, final price and written inclusions first; your reservation is confirmed only after those details are agreed.']
  ];
  const make=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n};
  const guide=make('section','tour-editorial-guide');guide.id='remy-tour-editorial-guide';
  const head=make('header','tour-editorial-heading');
  head.append(make('p','tour-editorial-kicker','THE REMY TRAVELS FIELD GUIDE'),make('h2','','A complete guide to '+(tour.name||'this experience')),make('p','tour-editorial-lead','Destination context, highlights, itinerary, price, inclusions and clear answers before you book.'));
  guide.append(head);
  const grid=make('div','tour-editorial-grid');
  function card(label,title,body,wide){
   const a=make('article','tour-editorial-card'+(wide?' tour-editorial-wide':''));
   a.append(make('span','tour-editorial-label',label),make('h3','',title));
   if(Array.isArray(body)){const ul=make('ul','');body.forEach(x=>ul.append(make('li','',x)));a.append(ul)}else a.append(make('p','',body));
   grid.append(a);
  }
  card('01 · EXPERIENCE CLASSIFICATION','What kind of experience is this?',category+'. This is the catalogue classification for the activity or service; it does not imply an official legal, heritage or conservation designation.');
  card('02 · DESTINATION GUIDE','Places, setting and significance',destination,true);
  card('03 · WHY IT MATTERS','Why choose this experience?',why);
  card('04 · HIGHLIGHTS','The moments to look forward to',highlights.length?highlights:['The locations and activities named in the experience title','Local arrangements confirmed before departure']);
  card('05 · PLACE-BY-PLACE GUIDE','What each highlight represents',placeGuide.length?placeGuide:['The named locations are confirmed in the booking itinerary.'],true);
  card('06 · ITINERARY & DURATION','How the experience is organised','Published duration: '+duration+'. '+(planning||'The exact pickup time, stop sequence, time at each location and return estimate are confirmed in writing for your date. Weather, sea state, permits, opening hours or provider operations may affect the final plan.'),true);
  card('07 · PRICE TRANSPARENCY','Price and final booking total','Published price: '+price+'. The final offer confirms the price basis (per person, vehicle, room or starting rate), availability, mandatory fees and the total for your group. No optional extra is assumed included unless listed in writing.');
  card('08 · INCLUDED','What is included',includedItems.length?includedItems:'The public summary is shown in the experience overview. Every included service will be itemised in your written booking confirmation; no unlisted service is assumed.');
  card('09 · EXCLUDED','What is not included',excludedItems.length?excludedItems:'Anything not expressly listed as included in your written booking confirmation is excluded. Optional activities, extra hours, personal purchases, tips, meals, entry fees or transport are not assumed covered.');
  card('10 · BEFORE YOU BOOK','Your confirmation checklist',['Date, guest count and exact pickup point','Price basis and final total for your group','Stop-by-stop itinerary and expected return','Written inclusions, exclusions and optional extras','Activity suitability and access requirements','Payment, cancellation and weather-change terms'],true);
  guide.append(grid);
  const faqBox=make('section','tour-editorial-faq');faqBox.append(make('p','tour-editorial-kicker','CLEAR ANSWERS BEFORE YOU BOOK'),make('h3','','Frequently asked questions'));
  faq.forEach(([q,a])=>{const item=make('details','tour-editorial-faq-item');item.append(make('summary','',q),make('p','',a));faqBox.append(item)});
  guide.append(faqBox,make('p','tour-editorial-disclaimer','REMY TRAVELS confirms final operating details before accepting a booking. If a detail is not stated in the written confirmation, treat it as unconfirmed rather than included.'));
  const content=main.querySelector('.content');if(content)content.insertAdjacentElement('afterend',guide);else main.append(guide);
  const schema=document.getElementById('remy-tour-editorial-faq-schema');if(schema)schema.remove();
  const json=document.createElement('script');json.type='application/ld+json';json.id='remy-tour-editorial-faq-schema';
  json.textContent=JSON.stringify({'@context':'https://schema.org','@type':'FAQPage',mainEntity:faq.map(([q,a])=>({'@type':'Question',name:q,acceptedAnswer:{'@type':'Answer',text:a}}))});document.head.append(json);
 }

 function applyPublicSettings(settings){
  if(!settings||typeof settings!=='object')return;
  const phone=String(settings.contactPhone||'').trim();
  const whatsapp=String(settings.whatsapp||'').replace(/[^0-9]/g,'');
  const instagram=String(settings.instagram||'').trim();
  const maps=String(settings.googleMaps||'').trim();
  document.querySelectorAll('a[href*="wa.me/"],a[href*="api.whatsapp.com/"]').forEach(a=>{if(whatsapp)a.href='https://wa.me/'+whatsapp});
  document.querySelectorAll('a[href^="tel:"]').forEach(a=>{if(phone)a.href='tel:'+phone.replace(/[^+0-9]/g,'');if(phone&&!a.dataset.remyPhoneApplied){a.textContent=phone;a.dataset.remyPhoneApplied='1'}});
  document.querySelectorAll('a[href*="instagram.com/"]').forEach(a=>{if(instagram)a.href=instagram});
  document.querySelectorAll('a[href*="maps.app.goo.gl/"],a[href*="google.com/maps"]').forEach(a=>{if(maps)a.href=maps});
  if(settings.footerText){document.querySelectorAll('footer .wrap,footer .footer-inner,.footer .wrap').forEach(node=>{let note=node.querySelector('.remy-live-footer-note');if(!note){note=document.createElement('p');note.className='remy-live-footer-note';note.style.cssText='margin:10px 0 0;font-size:12px;opacity:.82';node.append(note)}note.textContent=String(settings.footerText).slice(0,500)})}
  if(settings.announcement){let bar=document.querySelector('.remy-live-announcement');if(!bar){bar=document.createElement('div');bar.className='remy-live-announcement';bar.style.cssText='padding:9px 16px;text-align:center;background:#17231d;color:#f1ede3;font:600 11px/1.5 Arial,sans-serif;letter-spacing:.04em';document.body.prepend(bar)}bar.textContent=String(settings.announcement).slice(0,240)}
 }
 async function loadPublicSettings(){
  try{const response=await fetch('/api/site-settings/public',{cache:'no-store'});if(!response.ok)return;const data=await response.json();const settings=data.settings||{};window.REMY_DESTINATIONS=Array.isArray(settings.destinations)?settings.destinations:[];applyPublicSettings(settings);if(activeTour)renderTourBreadcrumb(activeTour)}catch(error){console.warn('REMY public settings unavailable',error)}
 }
 loadPublicSettings();
 async function sync(){
  try{
   await loadEditorialContent();
   const [apiResult,mapResult]=await Promise.allSettled([fetch('/api/tours',{cache:'no-store'}),fetch('/destination-tour-map.json',{cache:'no-cache'})]);
   if(apiResult.status!=='fulfilled'||!apiResult.value.ok)return;
   const data=await apiResult.value.json();
   destinationAssignments={};
   if(mapResult.status==='fulfilled'&&mapResult.value.ok){
    try{
     const mapData=await mapResult.value.json();
     if(mapData&&mapData.assignments&&typeof mapData.assignments==='object'&&!Array.isArray(mapData.assignments)){const allowedDestinations=new Set(Array.isArray(mapData.destinations)?mapData.destinations.filter(value=>typeof value==='string'):[]);destinationAssignments=Object.fromEntries(Object.entries(mapData.assignments).filter(([key,value])=>typeof key==='string'&&(value===null||(typeof value==='string'&&allowedDestinations.has(value)))).map(([key,value])=>[key,value||'']));}
    }catch(error){console.warn('REMY destination map unavailable; using live tour destinations',error)}
   }else console.warn('REMY destination map unavailable; using live tour destinations');
   const tour=(data.tours||[]).find(item=>item.slug===slug);if(!tour){
    document.title='Experience currently unavailable | REMY TRAVELS';
    let robots=document.querySelector('meta[name="robots"]');if(!robots){robots=document.createElement('meta');robots.name='robots';document.head.append(robots)}robots.content='noindex,follow';
    document.body.innerHTML='<main style="min-height:100vh;display:grid;place-items:center;background:#17231d;color:#f7f3e9;padding:28px;font:16px/1.6 Arial,sans-serif;text-align:center"><div><p style="letter-spacing:.2em;color:#c1a16b;font-size:12px">REMY TRAVELS · EXPERIENCE GUIDE</p><h1 style="font:500 38px Georgia,serif">This experience is not currently available.</h1><p>Please explore our other South Sinai experiences or contact our team for a private arrangement.</p><a style="display:inline-block;margin-top:16px;padding:12px 20px;background:#c1a16b;color:#17231d;text-decoration:none" href="/">Explore available experiences</a></div></main>';
    return;
   }
   activeTour=tour;renderTourBreadcrumb(tour);renderRelatedExperiences(tour,data.tours||[]);
   const title=document.querySelector('.hero h1');
   if(title&&tour.name){title.textContent=tour.name;document.title=tour.name+' | REMY TRAVELS';}
   const intro=document.querySelector('.hero>p');if(intro&&tour.description)intro.textContent=tour.description;
   const images=safeImages(tour.image_urls).filter(src=>typeof src==='string'&&(/^https?:\/\//i.test(src)||src.startsWith('/api/media/'))).slice(0,12);
   const heroImage=document.querySelector('.hero img.photo');
   if(heroImage&&images[0]){heroImage.src=optimizedImage(images[0],1100);heroImage.alt=(tour.name||'REMY TRAVELS experience')+'';heroImage.loading='eager';heroImage.fetchPriority='high';heroImage.decoding='async';heroImage.width=1100;heroImage.height=619;heroImage.style.width='100%';heroImage.style.height='auto';heroImage.style.aspectRatio='16 / 9';heroImage.style.minHeight='0';}
   const photoHost=(()=>{try{return new URL(images[0]).hostname}catch{return ''}})();
   const isReferencePhoto=/pexels\.com$|wikimedia\.org$|unsplash\.com$/i.test(photoHost);
   const oldNote=document.querySelector('.remy-photo-note');if(oldNote)oldNote.remove();
   if(isReferencePhoto&&heroImage){
    const note=document.createElement('p');note.className='remy-photo-note';
    note.textContent='Reference image · Ask our team for recent guest and route photos.';
    heroImage.insertAdjacentElement('afterend',note);
   }
   const price=document.querySelector('.hero .price');if(price)price.textContent='Price: '+(tour.price||'On request')+' · Duration: '+(tour.duration||'Flexible');
   buildGallery(tour,images);
   buildVideo(tour,images);
   if(window.MutationObserver&&!document.getElementById('remy-gallery-observer')){const marker=document.createElement('i');marker.id='remy-gallery-observer';marker.hidden=true;document.body.append(marker);const observer=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{if(node.nodeType!==1)return;if(node.matches?.('.media-section,.media-gallery,#remy-live-gallery'))node.remove();else node.querySelectorAll?.('.media-section,.media-gallery,#remy-live-gallery').forEach(el=>el.remove())})));observer.observe(document.body,{childList:true,subtree:true});window.setTimeout(()=>observer.disconnect(),8000);}
   const description=document.querySelector('meta[name="description"]');if(description&&tour.description)description.content=tour.description.slice(0,300);
   const ogTitle=document.querySelector('meta[property="og:title"]');if(ogTitle&&tour.name)ogTitle.content=tour.name+' | REMY TRAVELS';
   const ogDescription=document.querySelector('meta[property="og:description"]');if(ogDescription&&tour.description)ogDescription.content=tour.description.slice(0,300);
   const ogImage=document.querySelector('meta[property="og:image"]');if(ogImage&&images[0])ogImage.content=images[0];
   const twitterTitle=document.querySelector('meta[name="twitter:title"]');if(twitterTitle&&tour.name)twitterTitle.content=tour.name+' | REMY TRAVELS';
   const twitterDescription=document.querySelector('meta[name="twitter:description"]');if(twitterDescription&&tour.description)twitterDescription.content=tour.description.slice(0,300);
   const twitterImage=document.querySelector('meta[name="twitter:image"]');if(twitterImage&&images[0])twitterImage.content=images[0];
   updateStructuredData(tour,images);
   buildTourEditorialGuide(tour);
   buildDetailNavigation();
   addBookingConfirmationNote();
  }catch(error){console.warn('REMY live tour sync unavailable',error)}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',sync,{once:true});else sync();
})();
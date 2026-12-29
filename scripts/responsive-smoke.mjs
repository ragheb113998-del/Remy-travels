import { chromium, firefox, webkit } from 'playwright';
const browserName=process.env.REMY_BROWSER||'chromium';
const browserType={chromium,firefox,webkit}[browserName];
if(!browserType) throw new Error('REMY_BROWSER must be chromium, firefox, or webkit');
const browser=await browserType.launch({headless:true});
const cases=['/','/guides/','/guides/blue-hole-abu-galum/','/tours/blue/','/destinations/dahab/','/booking-tracking.html?reference=RT-1234567890ABCDEF1234567890ABCDEF','/hotels/see-breeze/','/admin.html'];
const errors=[],results=[],failedRequests=[],googleFontRequests=[];
for(const width of [320,360,375,390,414,768,1024,1440]){
 const isMobile=width<=700;const context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:isMobile?2:1,...(browserName==='firefox'?{}:{isMobile,hasTouch:isMobile})});const page=await context.newPage();await page.addInitScript(()=>{window.__REMY_TEST_WINDOW_ERRORS=[];window.addEventListener('error',event=>{window.__REMY_TEST_WINDOW_ERRORS.push({message:event.message,filename:event.filename,line:event.lineno,column:event.colno,stack:event.error?.stack||''})})});
 let capturedBooking=null,capturedServiceRequest=null,capturedPage=null,exchangeRateAttempts=0;
 page.on('pageerror',e=>errors.push(width+'px PAGEERROR '+page.url()+': '+e.name+': '+e.message+' | '+String(e.stack||'')));
 page.on('request',r=>{if(r.url().includes('fonts.googleapis.com')||r.url().includes('fonts.gstatic.com'))googleFontRequests.push({width,path:page.url(),url:r.url(),frameUrl:(()=>{try{return r.frame().url()}catch{return 'no-frame'}})(),resourceType:r.resourceType()})});
 page.on('requestfailed',r=>{if(r.url().includes('/assets/remy-i18n.js'))failedRequests.push({url:r.url(),failure:r.failure()?.errorText||'unknown'})});
 page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('net::ERR_FAILED')&&!m.text().includes('401 (Unauthorized)')&&!m.text().includes('503 (Service Unavailable)')){const loc=m.location();errors.push(width+'px CONSOLE '+page.url()+': '+m.text()+' @ '+(loc.url||'')+':'+(loc.lineNumber||0)+':'+(loc.columnNumber||0))}});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.startsWith('/api/')){
   let data={},status=200;
   if(url.pathname==='/api/me'){status=401;data={error:'Authentication required'}}
   else if(url.pathname==='/api/login'&&route.request().method()==='POST'){const login=JSON.parse(route.request().postData()||'{}');if(login.password==='ci-test-password')data={ok:true};else{status=401;data={error:'Incorrect password.'}}}
   else if(url.pathname==='/api/site-settings/public')data={settings:{defaultLanguage:'en',homeVideoUrl:'/api/media/ci-featured-video.mp4',homeVideoEnabled:true,homeVideoTitle:'Explore Sinai with REMY'}};
   else if(url.pathname.startsWith('/api/media/')){if(/\.(mp4|mov|webm)$/i.test(url.pathname)){await route.fulfill({status:206,headers:{'Content-Type':'video/mp4','Content-Range':'bytes 0-0/1','Accept-Ranges':'bytes'},body:'x'});}else{const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="864"><rect width="1536" height="864" fill="#123b3b"/></svg>';await route.fulfill({status:200,contentType:'image/svg+xml',body:svg});}return;}
   else if(url.pathname==='/api/exchange-rate'){
    exchangeRateAttempts++;
    if(width===390&&exchangeRateAttempts===1){status=503;data={error:'Temporary test outage'};}
    else data={base:'EUR',quote:'EGP',rate:58.9,updatedAt:'2026-12-10',source:'CI exchange-rate mock',sourceUrl:'https://frankfurter.dev/'};
   }
   else if(url.pathname==='/api/bookings'){if(route.request().method()==='POST'){capturedBooking=JSON.parse(route.request().postData()||'{}');data={ok:true,bookingCode:'RT-1234567890ABCDEF1234567890ABCDEF'}}else data={bookings:[]}}
   else if(url.pathname==='/api/booking-track')data={ok:true,booking:{reference:'RT-1234567890ABCDEF1234567890ABCDEF',experience:'Blue Hole & Abu Galum',travelDate:'2027-01-10',travellers:2,status:'confirmed',submittedAt:'2026-12-10 10:00:00',updatedAt:'2026-12-10 10:30:00'}}
   else if(url.pathname==='/api/tours')data={tours:[{slug:'blue',name:'Blue Hole & Abu Galum',category:'sea',price:'€32',duration:'Full day',active:1,image_urls:JSON.stringify(['data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22800%22 height=%22500%22%3E%3Crect width=%22800%22 height=%22500%22 fill=%22%23123b3b%22/%3E%3C/svg%3E','data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22800%22 height=%22500%22%3E%3Crect width=%22800%22 height=%22500%22 fill=%22%23d5b778%22/%3E%3C/svg%3E']),video_url:'',private_pricing:JSON.stringify([{min:1,max:2,amount:120,currency:'EUR'},{min:3,max:4,amount:160,currency:'EUR'}])}]};
   else if(url.pathname==='/api/tours/manage')data={tours:[{slug:'blue',name:'Blue Hole',category:'sea',price:'$35',duration:'8 hours',active:1,image_urls:'[]',private_pricing:JSON.stringify([{min:1,max:2,amount:120,currency:'EUR'}])}]};
   else if(url.pathname==='/api/service-requests'){if(route.request().method()==='POST'){capturedServiceRequest=JSON.parse(route.request().postData()||'{}');data={ok:true,requestCode:'RS-ABCDEF1234567890ABCDEF1234567890'}}else data={requests:[]}}
   else if(url.pathname==='/api/pages/coverage')data={languages:['en'],expected_page_count:57,expected_cell_count:57,cms_record_count:1,summary:{source:57},pages:[{page_key:'home',language:'en',coverage_status:'source',title_complete:true,description_complete:true,intro_complete:true,body_complete:true,cms_status:null}]};
   else if(url.pathname==='/api/pages/manage'){if(route.request().method()==='PUT'){capturedPage=JSON.parse(route.request().postData()||'{}');data={ok:true}}else data={pages:[{page_key:'home',language:'en',title:'English source page',description:'English source description',intro:'English source introduction',body:'English source content.',status:'published'}]}}
   else if(url.pathname==='/api/site-settings')data={settings:{defaultLanguage:'ar',siteTitle:'REMY TRAVELS'}};
   else if(url.pathname==='/api/pages'){const slug=url.searchParams.get('slug')||'home';const titles={guides:'Dahab & South Sinai Travel Guides | REMY TRAVELS','guide-blue-hole-abu-galum':'Blue Hole & Abu Galum Guide from Dahab | REMY TRAVELS','tour-blue':'Blue Hole & Abu Galum Tour | REMY TRAVELS'};data={page:{page_key:slug,language:'en',title:titles[slug]||'REMY TRAVELS | Signature Sinai & Red Sea Journeys from Dahab',description:'Explore Dahab and South Sinai with REMY TRAVELS.',intro:'Discover carefully planned journeys and travel experiences in Sinai.',body:slug.startsWith('guide-')?'Read practical travel information for Dahab and South Sinai.':''}}}
   else data={error:'Mocked API response'};
   await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});return;
  }
  if(url.origin!=='http://127.0.0.1:4173'){await route.abort();return}
  await route.continue();
 });
 for(const path of cases){
  try{
   const response=await page.goto('http://127.0.0.1:4173'+path,{waitUntil:'domcontentloaded',timeout:20000});
   await page.waitForTimeout(700);
   await page.evaluate(()=>window.scrollTo(0,0));
   const expectedTitles={'/guides/':'Dahab & South Sinai Travel Guides | REMY TRAVELS','/guides/blue-hole-abu-galum/':'Blue Hole & Abu Galum Guide from Dahab | REMY TRAVELS','/tours/blue/':'Blue Hole & Abu Galum | REMY TRAVELS'};
   if(expectedTitles[path]){const actualTitle=await page.title();const validTitle=path==='/tours/blue/'?actualTitle.startsWith('Blue Hole & Abu Galum')&&actualTitle.endsWith('| REMY TRAVELS'):actualTitle===expectedTitles[path];if(!validTitle)errors.push(width+'px '+path+' title mismatch: '+actualTitle);}
   if(path==='/tours/blue/')await page.waitForFunction(()=>document.documentElement.lang==='en',{timeout:5000}).catch(()=>errors.push(width+'px tour page did not stay in English'));
   if(path==='/destinations/dahab/'){
    await page.locator('#destinationTours .tour-card').first().waitFor({state:'visible',timeout:7000}).catch(()=>errors.push(width+'px destination catalogue did not render its mocked tour card'));
    const catalogue=await page.evaluate(()=>({busy:document.querySelector('#destinationTours')?.getAttribute('aria-busy'),count:document.querySelector('#destinationCount')?.textContent,status:document.querySelector('#destinationStatus')?.textContent,cards:document.querySelectorAll('#destinationTours .tour-card').length,title:document.querySelector('#destinationTours .tour-card h2')?.textContent,price:document.querySelector('#destinationTours .tour-card .tour-meta strong')?.textContent,overflow:document.documentElement.scrollWidth>innerWidth}));
    if(catalogue.busy!=='false')errors.push(width+'px destination catalogue loading state did not finish');
    if(catalogue.cards!==1||catalogue.title!=='Blue Hole & Abu Galum')errors.push(width+'px destination catalogue card content mismatch: '+JSON.stringify(catalogue));
    if(catalogue.price!=='€32')errors.push(width+'px destination catalogue price formatting mismatch: '+catalogue.price);
    if(catalogue.overflow)errors.push(width+'px destination catalogue has horizontal overflow');
   }

   if(path==='/tours/blue/'&&width<=700){
    const mobileLayout=await page.evaluate(()=>({bottomPadding:getComputedStyle(document.body).paddingBottom,bar:!!document.querySelector('.tour-mobile-actions'),heading:(()=>{const el=document.querySelector('main h1');if(!el)return null;const r=el.getBoundingClientRect();return {text:el.innerText,top:r.top,bottom:r.bottom,width:r.width,visible:r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth}})(),overflow:document.documentElement.scrollWidth>innerWidth}));
    if(!mobileLayout.bar&&parseFloat(mobileLayout.bottomPadding)>2)errors.push(width+'px tour page reserves unused mobile booking footer space: '+mobileLayout.bottomPadding);
    if(!mobileLayout.heading?.visible)errors.push(width+'px tour title is clipped or outside the viewport: '+JSON.stringify(mobileLayout.heading));
    if(mobileLayout.overflow)errors.push(width+'px tour page has horizontal overflow');
   }

   if(path==='/hotels/see-breeze/'&&width===1440){
    const hotelForm=page.locator('#hotelForm');
    await hotelForm.locator('#checkin').fill('2027-01-10');
    await hotelForm.locator('#checkout').fill('2027-01-13');
    await hotelForm.locator('#room').selectOption('Double');
    await hotelForm.locator('#guests').fill('2');
    await hotelForm.locator('#name').fill('CI Hotel Guest');
    await hotelForm.locator('#email').fill('ci-hotel@example.com');
    await hotelForm.locator('#contact').fill('+201554185751');
    await hotelForm.locator('#notes').fill('CI room request test');
    const estimate=await page.locator('#stayEstimate').textContent();
    if(!estimate.includes('€90')||!estimate.includes('3 nights'))errors.push('Hotel stay estimate did not calculate the expected 3-night total: '+estimate);
    await hotelForm.locator('button[type="submit"]').click();
    await page.locator('#stayConfirmation').waitFor({state:'visible',timeout:10000}).catch(()=>errors.push('Hotel reservation request confirmation did not appear'));
    if(!capturedServiceRequest||capturedServiceRequest.requestType!=='hotel'||capturedServiceRequest.name!=='CI Hotel Guest'||capturedServiceRequest.details?.property!=='See Breeze Dahab'||capturedServiceRequest.details?.nights!==3||capturedServiceRequest.details?.roomType!=='Double'||capturedServiceRequest.details?.ratePerNight!==30||capturedServiceRequest.details?.guests!==2)errors.push('Hotel reservation request payload mismatch: '+JSON.stringify(capturedServiceRequest));
    const hotelReference=(await page.locator('#stayConfirmation strong').textContent().catch(()=>'' )).replace('Request reference: ','').trim();
    if(hotelReference!=='RS-ABCDEF1234567890ABCDEF1234567890')errors.push('Hotel request reference is missing or incorrect: '+hotelReference);
    const hotelLinks=page.locator('#stayConfirmation a');
    const trackingHref=await hotelLinks.nth(0).getAttribute('href').catch(()=> '');
    if(!trackingHref.includes(encodeURIComponent(hotelReference))||!trackingHref.startsWith('/booking-tracking.html?reference='))errors.push('Hotel request tracking link is missing its reference: '+trackingHref);
    const hotelWhatsAppHref=await hotelLinks.nth(1).getAttribute('href').catch(()=> '');
    try{const parsed=new URL(hotelWhatsAppHref);const message=parsed.searchParams.get('text')||'';if(parsed.origin!=='https://wa.me'||parsed.pathname!=='/201554185751'||!message.includes(hotelReference)||!message.includes('See Breeze Dahab'))errors.push('Hotel WhatsApp handoff is invalid or missing request details');}catch{errors.push('Hotel WhatsApp URL is invalid: '+hotelWhatsAppHref)}
    if(await page.locator('#stayConfirmation').textContent().then(v=>!v.includes('Request reference: '+hotelReference)))errors.push('Hotel confirmation did not show the reference');
   }

   if(path==='/'&&width===320){
    const fontFiles=['dm-sans.woff2','manrope.woff2','playfair-display.woff2','playfair-display-italic.woff2','cormorant-garamond.woff2'];
    const fontResults=await page.evaluate(async files=>{await document.fonts.ready;const resources=await Promise.all(files.map(async file=>{const response=await fetch('/assets/fonts/'+file,{cache:'no-store'});return {file,ok:response.ok,status:response.status,bytes:Number(response.headers.get('content-length')||0)};}));const families=['DM Sans','Manrope','Playfair Display','Cormorant Garamond'];const loaded=await Promise.all(families.map(async family=>{await document.fonts.load('16px "'+family+'"');return {family,available:document.fonts.check('16px "'+family+'"')};}));await document.fonts.load('italic 16px "Playfair Display"');return {resources,loaded,italicPlayfair:document.fonts.check('italic 16px "Playfair Display"')};},fontFiles);
    for(const font of fontResults.resources)if(!font.ok||font.bytes===0)errors.push('Local font asset failed to load: '+JSON.stringify(font));
    for(const font of fontResults.loaded)if(!font.available)errors.push('Local font face is unavailable: '+font.family);
    if(!fontResults.italicPlayfair)errors.push('Local italic Playfair Display face is unavailable');
   }
   if(path==='/'){
    const destinationCards=page.locator('.category-hub .destination-grid > .destination-card');
    const destinationCount=await destinationCards.count();
    if(destinationCount<1)errors.push(width+'px homepage destination cards are missing');
    if(width<=700&&destinationCount){
     const boxes=[];
     for(let cardIndex=0;cardIndex<destinationCount;cardIndex++){
      const card=destinationCards.nth(cardIndex);
      await card.scrollIntoViewIfNeeded();
      await page.waitForTimeout(80);
      boxes.push(await card.evaluate(el=>{
       const r=el.getBoundingClientRect(),title=el.querySelector('.destination-title');
       const t=title?.getBoundingClientRect(),s=title?getComputedStyle(title):null;
       const scrollY=window.scrollY;return {left:r.left,right:r.right,top:r.top+scrollY,bottom:r.bottom+scrollY,width:r.width,height:r.height,titleText:title?.textContent?.trim()||'',titleVisible:!!title&&s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>0&&t.width>0&&t.height>0,titleInside:!!title&&t.left>=r.left-1&&t.right<=r.right+1&&t.top>=r.top-1&&t.bottom<=r.bottom+1};
      }));
     }
     for(const [cardIndex,b] of boxes.entries()){
      if(!b.titleText||!b.titleVisible||!b.titleInside)errors.push(width+'px destination card '+cardIndex+' has a missing, hidden, or clipped name: '+JSON.stringify(b));
      if(b.left< -1||b.right>width+1||b.width<width-42||b.height<230)errors.push(width+'px destination card '+cardIndex+' has invalid mobile geometry: '+JSON.stringify(b));
      if(cardIndex&&b.top<boxes[cardIndex-1].bottom-2)errors.push(width+'px destination cards '+(cardIndex-1)+' and '+cardIndex+' overlap: '+JSON.stringify([boxes[cardIndex-1],b]));
     }
    }
    const heroLayout=await page.evaluate(()=>{
     const image=document.querySelector('.hero-banner .hero-visual');
     const title=document.querySelector('.hero-banner .hero-banner-title');
     const actions=document.querySelector('.hero-banner .hero-banner-actions');
     if(!image||!title||!actions)return {missing:true};
     const box=el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height}};
     return {image:box(image),title:box(title),actions:box(actions),titlePosition:getComputedStyle(title).position,actionsPosition:getComputedStyle(actions).position,sectionDirection:getComputedStyle(image.parentElement).flexDirection};
    });
    if(heroLayout.missing)errors.push(width+'px homepage hero is missing its image, headline, or action group');
    else{
     if(heroLayout.titlePosition==='absolute'||heroLayout.titlePosition==='fixed'||heroLayout.title.top<heroLayout.image.bottom-2)errors.push(width+'px homepage headline overlaps the hero image: '+JSON.stringify(heroLayout));
     if(heroLayout.actionsPosition==='absolute'||heroLayout.actionsPosition==='fixed'||heroLayout.actions.top<heroLayout.title.bottom-2)errors.push(width+'px homepage actions overlap the headline: '+JSON.stringify(heroLayout));
     if(heroLayout.sectionDirection!=='column')errors.push(width+'px homepage hero must use a vertical content flow: '+JSON.stringify(heroLayout));
    }
    const featuredVideo=page.locator('#remy-home-video video');
    if(await featuredVideo.count()!==1)errors.push(width+'px homepage featured video must use a native video element');
    if(await featuredVideo.count()&&!(await featuredVideo.evaluate(video=>video.controls)))errors.push(width+'px homepage featured video controls are missing');
    if(await featuredVideo.count()&&!(await featuredVideo.evaluate(video=>video.autoplay&&video.muted&&video.defaultMuted&&video.loop&&video.playsInline)))errors.push(width+'px homepage video must be muted, inline, looping and configured for autoplay');
    if(await page.locator('#remy-home-video iframe').count())errors.push(width+'px homepage must not embed an Instagram iframe');
   }
   if(path==='/tours/blue/'){
    const unifiedCta=page.locator('.booking-options-unified a.btn[href="/?book=blue#tours"]');
    if(await page.locator('.remy-language-control').isVisible().catch(()=>false))errors.push(width+'px non-English language selector must be hidden');
    if((await page.locator('html').getAttribute('lang'))!=='en')errors.push(width+'px public tour page must remain English-only');
    if(await unifiedCta.count()!==1)errors.push(width+'px tour page must expose exactly one unified booking action');
    else if((await unifiedCta.textContent()).trim()!=='Request this experience · Group or private')errors.push(width+'px unified booking action label is incorrect');
    if(width<=700&&await unifiedCta.count()===1&&!await unifiedCta.isVisible())errors.push(width+'px unified booking action must remain visible on mobile');
   }
   if(width===390&&path==='/tours/blue/'){
    await page.locator('.price').first().evaluate(el=>{el.textContent='Price: €33 · Duration: mutation test'});
    await page.waitForFunction(()=>document.querySelector('.price .remy-egp-equivalent')?.textContent.includes('EGP 1,944'),{timeout:3000}).catch(()=>errors.push('Tour detail EGP equivalent was not restored after the live price text changed'));
   }
   if(path.startsWith('/booking-tracking.html')){await page.waitForFunction(()=>!document.querySelector('#result').hidden,{timeout:5000});if(await page.locator('#statusPill').textContent()!=='Request confirmed')errors.push(width+'px tracking page did not show the confirmed status');if(await page.locator('#resultReference').textContent()!=='RT-1234567890ABCDEF1234567890ABCDEF')errors.push(width+'px tracking page did not show the requested booking reference');if(await page.locator('#langToggle').count())errors.push(width+'px tracking page must not expose a language selector');if((await page.locator('html').getAttribute('lang'))!=='en')errors.push(width+'px tracking page must remain English-only');}
   if(path==='/'){
    const categoryTiles=page.locator('.destination-grid .destination-card');
    if(await categoryTiles.count()!==13)errors.push(width+'px homepage must show 10 destination/package cards plus 3 booking service cards');
    if(await page.locator('.destination-grid [data-tour-slug]').filter({visible:true}).count())errors.push(width+'px destination directory must contain destination links only, not tour cards');
    const sectionHrefs=await categoryTiles.evaluateAll(els=>els.map(el=>el.getAttribute('href')));
    const expectedSections=['cairo','sharm','dahab','hurghada','st-catherine','north-coast','jordan','jerusalem','lebanon','tour-packages'].map(slug=>'/destinations/'+slug+'/');
    if(expectedSections.some(href=>!sectionHrefs.includes(href)))errors.push(width+'px homepage is missing one or more dedicated experience section links');
    for(const slug of ['hotel-booking','intercity-transfers','airport-transfers'])if(!await page.locator('.destination-grid [data-destination="'+slug+'"][data-service-interest]').count())errors.push(width+'px homepage is missing booking service card '+slug);
    if(width===390&&exchangeRateAttempts<1)errors.push('Homepage currency script did not request the EUR/EGP exchange rate');
    if(width<=700){
     const menu=page.locator('#menu'),links=page.locator('#links');
     if(await menu.count()!==1||await links.count()!==1)errors.push(width+'px mobile navigation controls are missing');
     else{
      await menu.click();
      if(await menu.getAttribute('aria-expanded')!=='true'||!await links.evaluate(el=>el.classList.contains('show')))errors.push(width+'px mobile navigation did not open and expose expanded state');
      await menu.click();
      if(await menu.getAttribute('aria-expanded')!=='false')errors.push(width+'px mobile navigation did not close');
     }
    }
    const publicLanguage=await page.evaluate(()=>({dir:document.documentElement.dir,lang:document.documentElement.lang}));
    if(publicLanguage.lang!=='en'||publicLanguage.dir==='rtl')errors.push('Public homepage must remain English-only: '+JSON.stringify(publicLanguage));
    if(await page.locator('#languageToggle:visible, #lang:visible, .remy-language-control select:visible').count())errors.push('Public language selector must remain hidden while English-only mode is active');
   }

   if(width===390&&path==='/admin.html'){
    await page.waitForFunction(()=>!document.getElementById('loginView').classList.contains('hidden'));
    const loginLayout=await page.evaluate(()=>{const box=document.querySelector('.loginbox');const r=box.getBoundingClientRect();return {width:r.width,left:r.left,right:r.right,viewport:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,background:getComputedStyle(box).backgroundColor}});
    if(loginLayout.overflow||loginLayout.width>loginLayout.viewport||loginLayout.left<0)errors.push('390px admin login panel overflows: '+JSON.stringify(loginLayout));
    await page.locator('#password').fill('ci-test-password');
    await page.locator('#loginForm button[type="submit"]').click({force:true});
    await page.waitForFunction(()=>!document.getElementById('dashboard').classList.contains('hidden'));
    const adminMobile=await page.evaluate(()=>{const nav=document.querySelector('#dashboard .sidebar .nav');const cue=document.querySelector('#dashboard .sidebar .mobile-nav-cue');return {navOverflow:nav.scrollWidth>nav.clientWidth,overflow:document.documentElement.scrollWidth>innerWidth,cue:cue?.textContent?.trim(),cueVisible:!!cue&&getComputedStyle(cue).display!=='none'&&cue.getBoundingClientRect().width>0,sidebar:getComputedStyle(document.querySelector('#dashboard .sidebar')).backgroundColor,main:getComputedStyle(document.querySelector('#dashboard .main')).backgroundColor}});
    if(!adminMobile.navOverflow||!adminMobile.cueVisible||!adminMobile.cue.includes('SWIPE'))errors.push('390px admin navigation does not clearly indicate horizontal scrolling: '+JSON.stringify(adminMobile));
    const initialCurrent=await page.locator('#dashboard .nav [data-page="overview"]').getAttribute('aria-current');
    await page.locator('#dashboard .nav [data-page="bookings"]').click();
    const navCurrent=await page.locator('#dashboard .nav [aria-current="page"]').getAttribute('data-page');
    if(initialCurrent!=='page'||navCurrent!=='bookings')errors.push('390px admin navigation does not expose the active page to assistive technology: initial='+initialCurrent+', current='+navCurrent);
    if(adminMobile.overflow)errors.push('390px admin dashboard has horizontal page overflow');
    if(adminMobile.sidebar!=='rgb(16, 29, 30)'&&adminMobile.sidebar!=='rgba(0, 0, 0, 0)')errors.push('390px admin sidebar dark surface mismatch: '+adminMobile.sidebar);
   }

   if(width===1440&&path==='/admin.html'){
    await page.waitForFunction(()=>!document.getElementById('loginView').classList.contains('hidden'));
    await page.locator('#password').fill('wrong-ci-password');
    await page.locator('#loginForm button[type="submit"]').click({force:true});
    await page.waitForFunction(()=>document.getElementById('loginMsg').textContent==='Incorrect password.');
    await page.locator('#password').fill('ci-test-password');
    await page.locator('#loginForm button[type="submit"]').click({force:true});
    await page.waitForFunction(()=>!document.getElementById('dashboard').classList.contains('hidden'));
    if(!await page.locator('.booking-alert-panel').count()||!await page.locator('#enableBookingAlerts').isVisible())errors.push('Admin live booking alert controls are missing');
    await page.locator('[data-page="pages"]').click();
    if(await page.locator('#cmsLanguage:visible').count())errors.push('Admin CMS exposes a visible language selector');
    if(await page.locator('#cmsLanguage').inputValue()!=='en')errors.push('Admin CMS language is not fixed to English');
    await page.waitForFunction(()=>document.getElementById('cmsTitle').value==='English source page');
    await page.locator('#cmsTitle').fill('English CMS save test');
    await page.locator('#cmsDescription').fill('English-only CMS description test');
    await page.locator('#cmsIntro').fill('English-only CMS introduction test');
    await page.locator('#cmsBody').fill('This content is saved in English only.');
    await page.locator('#pageContentForm button[type="submit"]').click();
    await page.waitForFunction(()=>document.getElementById('cmsSaveMsg').textContent==='English page saved successfully.');
    if(!capturedPage||capturedPage.title!=='English CMS save test'||capturedPage.language!=='en')errors.push('CMS editor did not submit English page data');
    const preview=await page.locator('#cmsPreviewTitle').textContent();
    if(preview!=='English CMS save test')errors.push('CMS live preview did not update with the English title');
    await page.locator('[data-page="ai"]').click();
    if(!(await page.locator('#aiTranslationDisabled').textContent()).includes('English as its only active language'))errors.push('AI Studio does not communicate the English-only policy');
    if(await page.locator('#runAiDrafts').count())errors.push('Multilingual AI draft generation is still exposed');
    await page.locator('[data-page="settings"]').click();
    if(await page.locator('[name="defaultLanguage"]').inputValue()!=='en')errors.push('Admin settings restored a legacy non-English website language');
   }
   if(width===1440&&path==='/'){
    await page.evaluate(()=>{window.open=()=>({opener:null,location:{set href(value){window.__testWhatsAppUrl=value}}});document.getElementById('modal').classList.add('open');document.querySelector('#bookingForm [name="experience"]').value='Blue Hole test booking'});
    await page.locator('#bookingForm [name="name"]').fill('CI Test Guest');
    await page.locator('#bookingForm [name="contact"]').fill('ci-test@example.com');
    await page.locator('#bookingForm [name="nationality"]').selectOption('British');
    await page.locator('#bookingForm [name="date"]').fill('2027-01-10');
    const policyConsent=page.locator('#bookingForm [name="policyConsent"]');
    if(await policyConsent.count()!==1||!(await policyConsent.evaluate(el=>el.required)))errors.push('Booking form must require acknowledgement of the published policies');
    await policyConsent.check();
    await page.locator('#bookingForm button[type="submit"]').click();
    await page.waitForFunction(()=>!document.querySelector('#bookingConfirmation').hidden&&!!document.querySelector('#bookingConfirmationCode').textContent);
    const wa=await page.evaluate(()=>window.__testWhatsAppUrl||'');
    if(!capturedBooking||capturedBooking.name!=='CI Test Guest'||capturedBooking.contact!=='ci-test@example.com'||capturedBooking.nationality!=='British'||!String(capturedBooking.service||'').includes('Blue Hole test booking')||Number(capturedBooking.guests)!==2||!String(capturedBooking.notes||'').includes('GROUP TOUR'))errors.push('Group booking payload mismatch: '+JSON.stringify(capturedBooking));
    if(wa)errors.push('Website booking unexpectedly redirected to WhatsApp');
    if(await page.locator('#bookingConfirmation').isHidden()||!await page.locator('#bookingConfirmationCode').textContent())errors.push('On-site booking confirmation and reference were not displayed');
    await page.evaluate(()=>document.getElementById('modal').classList.remove('open'));
    if(await page.locator('#privateCards').isVisible().catch(()=>false))errors.push('Legacy private-tour catalogue must remain hidden on the section-only homepage');
    // Exercise the separate service-request path and verify its saved-reference WhatsApp handoff.
    const serviceForm=page.locator('#tripForm');
    await serviceForm.locator('[name="name"]').fill('CI Service Guest');
    await serviceForm.locator('[name="contact"]').fill('ci-service@example.com');
    await serviceForm.locator('[name="date"]').fill('2027-01-12');
    await serviceForm.locator('[name="travellers"]').selectOption('3');
    await serviceForm.locator('[name="interest"]').selectOption({label:'Airport transfer'});
    await serviceForm.locator('[name="length"]').selectOption({label:'Day trip'});
    await serviceForm.locator('[name="notes"]').fill('CI pickup: Dahab hotel; flight arrival details to follow.');
    const serviceValidity=await serviceForm.evaluate(form=>({valid:form.checkValidity(),invalid:Array.from(form.elements).filter(el=>!el.checkValidity()).map(el=>({name:el.name,type:el.type,value:el.value,validationMessage:el.validationMessage}))}));
    if(!serviceValidity.valid)errors.push('Service request form is blocked by native validation: '+JSON.stringify(serviceValidity.invalid));
    await serviceForm.locator('button[type="submit"]').click();
    const servicePanel=page.locator('#custom .service-request-confirmation');
    await servicePanel.waitFor({state:'visible',timeout:10000}).catch(()=>errors.push('Service request confirmation panel did not appear'));
    const serviceFormError=(await page.locator('#bookingFormError').textContent().catch(()=>'' )).trim();
    if(serviceFormError)errors.push('Service request form error: '+serviceFormError);
    if(!capturedServiceRequest||capturedServiceRequest.requestType!=='airport'||capturedServiceRequest.name!=='CI Service Guest'||capturedServiceRequest.contact!=='ci-service@example.com'||capturedServiceRequest.details?.interest!=='Airport transfer'||capturedServiceRequest.details?.notes!=='CI pickup: Dahab hotel; flight arrival details to follow.')errors.push('Service request payload mismatch: '+JSON.stringify(capturedServiceRequest));
    const serviceReference=(await servicePanel.locator('strong').first().textContent().catch(()=>'' )).trim();
    if(serviceReference!=='RS-ABCDEF1234567890ABCDEF1234567890')errors.push('Service request confirmation reference is missing or incorrect: '+serviceReference);
    const serviceTrack=await servicePanel.locator('a').first().getAttribute('href').catch(()=> '');
    if(!serviceTrack.includes(encodeURIComponent(serviceReference))||!serviceTrack.startsWith('/booking-tracking.html?reference='))errors.push('Service request tracking link is missing its saved reference: '+serviceTrack);
    const serviceWhatsApp=servicePanel.locator('a').nth(1);
    const serviceWhatsAppHref=await serviceWhatsApp.getAttribute('href').catch(()=> '');
    let serviceMessage='';
    try{const parsed=new URL(serviceWhatsAppHref);serviceMessage=parsed.searchParams.get('text')||'';if(parsed.origin!=='https://wa.me'||parsed.pathname!=='/201554185751')errors.push('Service request WhatsApp destination is incorrect');}catch{errors.push('Service request WhatsApp URL is invalid: '+serviceWhatsAppHref)}
    if(!serviceMessage.includes(serviceReference)||!serviceMessage.includes('CI Service Guest')||!serviceMessage.includes('ci-service@example.com')||!serviceMessage.includes('Airport transfer')||!serviceMessage.includes('CI pickup: Dahab hotel'))errors.push('Service request WhatsApp message is missing saved request details');
    if(!serviceMessage.includes('not confirmed until your team issues official confirmation'))errors.push('Service request WhatsApp message does not explain pending confirmation');
    if(await serviceWhatsApp.getAttribute('target')!=='_blank'||await serviceWhatsApp.getAttribute('rel')!=='noopener noreferrer')errors.push('Service request WhatsApp link must open safely in a new tab');
   }
   if(path==='/'&&width<=900){
    const menu=page.locator('#menu');if(width<=700&&browserName!=='firefox')await menu.tap();else await menu.click();
    const menuVisible=await page.locator('#links').evaluate(e=>getComputedStyle(e).display!=='none');
    if(!menuVisible)errors.push('Mobile/tablet navigation did not open at '+width+'px');
    if(await menu.getAttribute('aria-expanded')!=='true')errors.push('Mobile navigation did not expose expanded state at '+width+'px');
    if(width<=700){
     const heading=await page.locator('.hero-banner-title').evaluate(el=>{const r=el.getBoundingClientRect();return {fontSize:parseFloat(getComputedStyle(el).fontSize),left:r.left,right:r.right,height:r.height}});
     if(heading.fontSize>36)errors.push('Mobile hero heading is oversized at '+width+'px: '+JSON.stringify(heading));
     if(heading.left< -1||heading.right>width+1)errors.push('Mobile hero heading is clipped at '+width+'px: '+JSON.stringify(heading));
     if(heading.fontSize<22||heading.fontSize>32)errors.push('Mobile hero heading does not use the mobile design scale at '+width+'px: '+JSON.stringify(heading));
     const hero=await page.locator('.hero-banner').evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,width:r.width,scrollWidth:el.scrollWidth}});
     const artwork=await page.locator('.hero-banner .hero-visual').evaluate(el=>{const r=el.getBoundingClientRect(),img=el.querySelector('img');return {left:r.left,right:r.right,width:r.width,height:r.height,ratio:r.width/r.height,objectFit:getComputedStyle(img).objectFit,loaded:img.complete&&img.naturalWidth>0}});
     const titleTop=await page.locator('.hero-banner-title').evaluate(el=>el.getBoundingClientRect().top);
     const artworkBottom=await page.locator('.hero-banner .hero-visual').evaluate(el=>el.getBoundingClientRect().bottom);
     if(Math.abs(hero.width-width)>1)errors.push('Mobile hero does not span the viewport at '+width+'px: '+JSON.stringify(hero));
     if(artwork.width<width-2||artwork.ratio<1.7||artwork.ratio>1.85)errors.push('Mobile hero artwork has incorrect responsive proportions at '+width+'px: '+JSON.stringify(artwork));
     if(!artwork.loaded)errors.push('Mobile hero artwork did not load at '+width+'px');
     if(artworkBottom>titleTop)errors.push('Mobile hero title overlaps the artwork at '+width+'px');
     const cssLink=await page.locator('link[href*="remy-luxury-sinai.css"]').getAttribute('href');
     if(!cssLink||!cssLink.includes('?v=5'))errors.push('Mobile stylesheet cache version is stale at '+width+'px: '+cssLink);
     const ctas=await page.locator('.hero-banner-actions .btn').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}}));
     if(ctas.some(r=>r.left< -1||r.right>width+1||r.width<110||r.height<44))errors.push('Mobile hero CTA is clipped or too small at '+width+'px: '+JSON.stringify(ctas));
     if(ctas.length===2&&Math.max(ctas[0].top,ctas[1].top)<Math.min(ctas[0].bottom,ctas[1].bottom)&&Math.min(ctas[0].right,ctas[1].right)-Math.max(ctas[0].left,ctas[1].left)>2)errors.push('Mobile hero CTAs overlap at '+width+'px: '+JSON.stringify(ctas));
     await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(260);const dock=page.locator('.mobile-booking');if(!await dock.isVisible())errors.push('Mobile booking dock is missing at '+width+'px when the page is at the top');
     const dockHeight=await dock.locator('a').first().evaluate(el=>el.getBoundingClientRect().height);
     if(dockHeight<44)errors.push('Mobile booking dock touch target is too small at '+width+'px: '+dockHeight);
     if(browserName!=='firefox')await menu.tap();else await menu.click();
    }else await menu.click();
    if(await menu.getAttribute('aria-expanded')!=='false')errors.push('Mobile navigation did not close at '+width+'px');
    if(await page.locator('#languageToggle:visible, #lang:visible, .remy-language-control select:visible').count())errors.push('Public language selector must remain hidden at '+width+'px');
   }
   if(path==='/'){
    const layout=await page.evaluate(()=> {
     const box=el=>{if(!el)return null;const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
     const hero=document.querySelector('.hero-banner'),visual=hero?.querySelector('.hero-visual'),title=hero?.querySelector('.hero-banner-title'),actions=hero?.querySelector('.hero-banner-actions');
     const brand=document.querySelector('.nav .brand'),links=document.querySelector('.nav .links'),right=document.querySelector('.nav .navright'),menu=document.querySelector('.nav #menu');
     return {hero:box(hero),visual:box(visual),title:box(title),actions:box(actions),brand:box(brand),links:box(links),navright:box(right),menuDisplay:menu?getComputedStyle(menu).display:'missing',linksDisplay:links?getComputedStyle(links).display:'missing'};
    });
    if(!layout.hero||!layout.visual||!layout.title||!layout.actions)errors.push(width+'px homepage hero is missing a required layout element');
    else{
     const headingArea=layout.hero;
     if(layout.title.top<headingArea.top-2||layout.title.bottom>headingArea.bottom+2)errors.push(width+'px homepage heading is outside its expected hero section: '+JSON.stringify(layout));
     if(layout.title.top<layout.visual.bottom-2)errors.push(width+'px homepage heading overlaps the hero image: '+JSON.stringify(layout));
     if(layout.title.bottom>layout.actions.top+2)errors.push(width+'px homepage actions overlap the heading: '+JSON.stringify(layout));
     if(layout.actions.left< -1||layout.actions.right>width+1)errors.push(width+'px homepage action row is outside the viewport: '+JSON.stringify(layout.actions));
     const ctas=await page.locator('.hero-banner-actions .btn').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}}));
     if(!ctas.length||ctas.some(r=>r.left< -1||r.right>width+1||r.width<100||r.height<44))errors.push(width+'px homepage CTA is clipped or too small: '+JSON.stringify(ctas));
    }
    if(width<=1200){
     if(layout.menuDisplay==='none')errors.push(width+'px tablet/mobile menu button is hidden');
     if(layout.linksDisplay!=='none')errors.push(width+'px tablet/mobile navigation links should be collapsed by default');
     if(layout.brand&&layout.navright&&layout.brand.right>layout.navright.left+2)errors.push(width+'px brand and menu controls overlap: '+JSON.stringify(layout));
    }else{
     if(layout.menuDisplay!=='none')errors.push(width+'px desktop menu button should be hidden');
     if(layout.linksDisplay==='none')errors.push(width+'px desktop navigation links are hidden');
     if(layout.brand&&layout.links&&layout.brand.right>layout.links.left+2)errors.push(width+'px brand overlaps desktop navigation: '+JSON.stringify(layout));
     if(layout.links&&layout.navright&&layout.links.right>layout.navright.left+2)errors.push(width+'px desktop navigation overlaps action controls: '+JSON.stringify(layout));
    }
    const headingCollisions=await page.locator('.sectionhead').evaluateAll(els=>els.filter(section=>{
     const title=section.querySelector('h2'),copy=section.querySelector(':scope > p');if(!title||!copy)return false;
     const a=title.getBoundingClientRect(),b=copy.getBoundingClientRect();
     return a.width>0&&b.width>0&&a.left<b.right-2&&a.right>b.left+2&&a.top<b.bottom-2&&a.bottom>b.top+2;
    }).length);
    if(headingCollisions)errors.push(width+'px '+headingCollisions+' section heading/description pairs overlap');
   }
   const state=await page.evaluate(()=>{const viewportWidth=visualViewport?.width||innerWidth;const insideHorizontalScroller=el=>{for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement){const s=getComputedStyle(p);if((s.overflowX==='auto'||s.overflowX==='scroll')&&p.scrollWidth>p.clientWidth+1)return true;}return false};return {width:innerWidth,visualWidth:viewportWidth,visualScale:visualViewport?.scale||null,scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,h1:!!document.querySelector('h1'),lang:document.documentElement.lang,title:document.title,readyState:document.readyState,languageControl:[...document.querySelectorAll('#languageToggle,#lang,.remy-language-control select')].some(e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0}),identityStylesheet:[...document.styleSheets].some(x=>{const href=x.href||'';return href.includes('remy-identity.css')||href.includes('remy-home-identity.css')||href.includes('remy-hybrid-identity.css')||href.includes('remy-final-identity.css')}),scripts:[...document.scripts].map(s=>s.getAttribute('src')).filter(Boolean),htmlTail:document.documentElement.outerHTML.slice(-500),overflowElements:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return !insideHorizontalScroller(e)&&(r.right>viewportWidth+1||r.left< -1)}).slice(0,20).map(e=>({tag:e.tagName,id:e.id,cls:String(e.className).slice(0,100),left:Math.round(e.getBoundingClientRect().left),right:Math.round(e.getBoundingClientRect().right),width:Math.round(e.getBoundingClientRect().width),scrollWidth:e.scrollWidth,clientWidth:e.clientWidth})),scrollingNodes:[...document.querySelectorAll('body *')].filter(e=>e.scrollWidth>e.clientWidth+8).slice(0,15).map(e=>({tag:e.tagName,id:e.id,cls:String(e.className).slice(0,100),scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,overflowX:getComputedStyle(e).overflowX})),layoutChildren:[...document.querySelectorAll('.hero>*,.booking-options-unified,.booking-options-unified>*,.loginwrap,.loginbox,.loginbox .logo,.loginbox .logo img')].map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {tag:e.tagName,cls:String(e.className).slice(0,90),left:Math.round(r.left),right:Math.round(r.right),width:Math.round(r.width),scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,minWidth:s.minWidth,maxWidth:s.maxWidth,whiteSpace:s.whiteSpace,display:s.display,gridTemplateColumns:s.gridTemplateColumns}}),tourEditorialStylesheet:[...document.styleSheets].some(x=>(x.href||'').includes('remy-tour-editorial.css')),bookingOptions:[...document.querySelectorAll('.booking-options-unified')].map(e=>({display:getComputedStyle(e).display,gridTemplateColumns:getComputedStyle(e).gridTemplateColumns,width:e.getBoundingClientRect().width,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth})),heroOverflow:(()=>{const e=document.querySelector('.hero');if(!e)return null;const s=getComputedStyle(e),b=getComputedStyle(e,'::before'),a=getComputedStyle(e,'::after');return {overflowX:s.overflowX,overflowY:s.overflowY,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,before:{content:b.content,width:b.width,left:b.left,right:b.right,position:b.position,transform:b.transform},after:{content:a.content,width:a.width,left:a.left,right:a.right,position:a.position,transform:a.transform}}})(),rootOverflow:{html:getComputedStyle(document.documentElement).overflowX,body:getComputedStyle(document.body).overflowX,clientWidth:document.documentElement.clientWidth},windowErrors:window.__REMY_TEST_WINDOW_ERRORS||[],adminLoginState:document.querySelector('#loginForm')?{form:!!document.querySelector('#loginForm'),submitHandler:typeof document.querySelector('#loginForm').onsubmit,loginVisible:!document.querySelector('#loginView')?.classList.contains('hidden'),dashboardVisible:!document.querySelector('#dashboard')?.classList.contains('hidden')}:null}});
   const overflow=Math.max(state.scrollWidth,state.bodyWidth)-Math.min(state.width,state.visualWidth||state.width);
   if(!response||response.status()>=400)errors.push(path+' '+width+'px: HTTP '+(response?.status()||'no response'));
   if(overflow>8)errors.push(path+' '+width+'px: horizontal overflow '+overflow+'px');
   if(path!=='/admin.html'&&!state.h1)errors.push(path+' '+width+'px: missing H1');
   if(path!=='/admin.html'&&state.languageControl)errors.push(path+' '+width+'px: public language selector must be hidden in English-only mode');
   if(!state.identityStylesheet)errors.push(path+' '+width+'px: REMY identity stylesheet did not load');
   results.push({path,viewport:width,...state,overflow});
  }catch(e){errors.push(path+' '+width+'px: '+e.message)}
 }
 await page.close();
}
await browser.close();
const overflowResults=results.filter(item=>item.overflow>8).map(({path,viewport,width,visualWidth,scrollWidth,bodyWidth,overflow,overflowElements,scrollingNodes,layoutChildren,tourEditorialStylesheet,bookingOptions,heroOverflow,rootOverflow,windowErrors,adminLoginState})=>({path,viewport,width,visualWidth,scrollWidth,bodyWidth,overflow,overflowElements,scrollingNodes,layoutChildren,tourEditorialStylesheet,bookingOptions,heroOverflow,rootOverflow,windowErrors,adminLoginState}));
const pageDiagnostics=results.filter(item=>item.windowErrors?.length||item.adminLoginState).map(({path,viewport,windowErrors,adminLoginState,rootOverflow})=>({path,viewport,windowErrors,adminLoginState,rootOverflow}));
if(googleFontRequests.length)errors.push('External Google Fonts requests were detected: '+JSON.stringify(googleFontRequests));
console.log(JSON.stringify({browser:browserName,tested:results.length,errors,failedRequests,googleFontRequests,overflowResults,pageDiagnostics},null,2));
if(errors.length)process.exit(1);

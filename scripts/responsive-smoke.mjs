import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true});
const cases=['/','/guides/','/guides/blue-hole-abu-galum/','/tours/blue/','/booking-tracking.html?reference=RT-CI-TEST-1234','/admin.html'];
const errors=[],results=[],failedRequests=[];
for(const width of [320,360,375,390,414,768,1024,1440]){
 const isMobile=width<=700;const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:isMobile?2:1,isMobile,hasTouch:isMobile});
 let capturedBooking=null,capturedPage=null,exchangeRateAttempts=0;
 page.on('pageerror',e=>errors.push(width+'px '+page.url()+': '+e.message));
 page.on('requestfailed',r=>{if(r.url().includes('/assets/remy-i18n.js'))failedRequests.push({url:r.url(),failure:r.failure()?.errorText||'unknown'})});
 page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('net::ERR_FAILED')&&!m.text().includes('401 (Unauthorized)')&&!m.text().includes('503 (Service Unavailable)'))errors.push(width+'px console '+page.url()+': '+m.text())});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.startsWith('/api/')){
   let data={},status=200;
   if(url.pathname==='/api/me'){status=401;data={error:'Authentication required'}}
   else if(url.pathname==='/api/login'&&route.request().method()==='POST'){const login=JSON.parse(route.request().postData()||'{}');if(login.password==='ci-test-password')data={ok:true};else{status=401;data={error:'Incorrect password.'}}}
   else if(url.pathname==='/api/site-settings/public')data={settings:{defaultLanguage:'en'}};
   else if(url.pathname==='/api/exchange-rate'){
    exchangeRateAttempts++;
    if(width===390&&exchangeRateAttempts===1){status=503;data={error:'Temporary test outage'};}
    else data={base:'EUR',quote:'EGP',rate:58.9,updatedAt:'2026-12-10',source:'CI exchange-rate mock',sourceUrl:'https://frankfurter.dev/'};
   }
   else if(url.pathname==='/api/bookings'){if(route.request().method()==='POST'){capturedBooking=JSON.parse(route.request().postData()||'{}');data={ok:true,bookingCode:'RT-CI-TEST-1234'}}else data={bookings:[]}}
   else if(url.pathname==='/api/booking-track')data={ok:true,booking:{reference:'RT-CI-TEST-1234',experience:'Blue Hole & Abu Galum',travelDate:'2027-01-10',travellers:2,status:'confirmed',submittedAt:'2026-12-10 10:00:00',updatedAt:'2026-12-10 10:30:00'}}
   else if(url.pathname==='/api/tours')data={tours:[{slug:'blue',name:'Blue Hole & Abu Galum',category:'sea',price:'€32',duration:'Full day',active:1,image_urls:JSON.stringify(['data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22800%22 height=%22500%22%3E%3Crect width=%22800%22 height=%22500%22 fill=%22%23123b3b%22/%3E%3C/svg%3E','data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22800%22 height=%22500%22%3E%3Crect width=%22800%22 height=%22500%22 fill=%22%23d5b778%22/%3E%3C/svg%3E']),video_url:'',private_pricing:JSON.stringify([{min:1,max:2,amount:120,currency:'EUR'},{min:3,max:4,amount:160,currency:'EUR'}])}]};
   else if(url.pathname==='/api/tours/manage')data={tours:[{slug:'blue',name:'Blue Hole',category:'sea',price:'$35',duration:'8 hours',active:1,image_urls:'[]',private_pricing:JSON.stringify([{min:1,max:2,amount:120,currency:'EUR'}])}]};
   else if(url.pathname==='/api/service-requests')data={requests:[]};
   else if(url.pathname==='/api/pages/coverage')data={languages:['en','ar','ru'],expected_page_count:57,expected_cell_count:798,cms_record_count:2,summary:{source:57,partial:1,missing:740},pages:[{page_key:'home',language:'ar',coverage_status:'partial',title_complete:true,description_complete:true,intro_complete:true,body_complete:false,cms_status:'draft'},{page_key:'tour-white',language:'ar',coverage_status:'missing',title_complete:false,description_complete:false,intro_complete:false,body_complete:false,cms_status:null},{page_key:'home',language:'en',coverage_status:'source',title_complete:true,description_complete:true,intro_complete:true,body_complete:true,cms_status:null}]};
   else if(url.pathname==='/api/pages/manage'){if(route.request().method()==='PUT'){capturedPage=JSON.parse(route.request().postData()||'{}');data={ok:true}}else data={pages:[{page_key:'home',language:'ar',title:'عنوان الصفحة',description:'وصف الصفحة',intro:'مقدمة الصفحة',body:'',status:'published'}]}}
   else if(url.pathname==='/api/pages'){const slug=url.searchParams.get('slug')||'home';data={page:{page_key:slug,language:url.searchParams.get('lang')||'en',title:'اختبار الصفحة | REMY TRAVELS',description:'وصف تجريبي للصفحة باللغة العربية.',intro:'مقدمة تجريبية باللغة العربية لاختبار اتجاه الصفحة.',body:slug.startsWith('guide-')?'فقرة عربية تجريبية للاختبار.':''}}}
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
   if(path==='/tours/blue/')await page.waitForFunction(()=>!!document.querySelector('#lang,.remy-language-control select'),{timeout:5000}).catch(()=>{});
   if(path==='/tours/blue/'){await page.waitForFunction(()=>!!document.querySelector('.price .remy-egp-equivalent'),{timeout:5000}).catch(()=>errors.push(width+'px tour detail page did not display EGP beside its EUR price'));}
   if(path==='/tours/blue/'){
    const groupCta=page.locator('a[href*="book=blue"][href*="mode=group"]').first();
    const privateCta=page.locator('a[href*="book=blue"][href*="mode=private"]').first();
    const languageSelect=page.locator('.remy-language-control select');
    const localeCta={
     en:['Check availability','Request private price'],
     ar:['تحقق من التوافر','اطلب سعر رحلة خاصة'],
     ru:['Узнать о наличии мест','Запросить цену частной поездки'],
     pl:['Sprawdź dostępność','Zapytaj o cenę wycieczki prywatnej'],
     fr:['Vérifier les disponibilités','Demander un tarif privé'],
     es:['Consultar disponibilidad','Solicitar precio privado'],
     de:['Verfügbarkeit prüfen','Preis für Privattour anfragen']
    };
    for(const [locale,labels] of Object.entries(localeCta)){
     await languageSelect.selectOption(locale);
     await page.waitForFunction(code=>document.documentElement.lang===code,locale);
     const direction=await page.locator('html').getAttribute('dir');
     if(direction!==(locale==='ar'?'rtl':'ltr'))errors.push(width+'px '+locale+' document direction is incorrect: '+direction);
     if((await groupCta.textContent()).trim()!==labels[0])errors.push(width+'px '+locale+' group CTA label was not localized');
     if((await privateCta.textContent()).trim()!==labels[1])errors.push(width+'px '+locale+' private CTA label was not localized');
    }
    await languageSelect.selectOption('ar');
    await page.waitForFunction(()=>document.documentElement.lang==='ar');
    if(width<=700){
     const mobileGroup=page.locator('.tour-mobile-actions a.group-action');
     const mobilePrivate=page.locator('.tour-mobile-actions a.private-action');
     if(await mobileGroup.count()!==1||await mobilePrivate.count()!==1)errors.push(width+'px mobile tour booking dock must contain exactly two actions');
     if((await mobileGroup.textContent()).trim()!=='تحقق من التوافر')errors.push(width+'px Arabic mobile group CTA was not localized');
     if((await mobilePrivate.textContent()).trim()!=='اطلب سعر رحلة خاصة')errors.push(width+'px Arabic mobile private CTA was not localized');
     if(!(await mobileGroup.getAttribute('href')||'').includes('mode=group')||!(await mobilePrivate.getAttribute('href')||'').includes('mode=private'))errors.push(width+'px mobile tour dock lost the selected booking modes');
    }
    await languageSelect.selectOption('en');
    if(width<=700){
     if((await page.locator('.tour-mobile-actions a.group-action').textContent()).trim()!=='Check availability')errors.push(width+'px English mobile group CTA was not localized');
     if((await page.locator('.tour-mobile-actions a.private-action').textContent()).trim()!=='Request private price')errors.push(width+'px English mobile private CTA was not localized');
    }
   }
   if(width===390&&path==='/tours/blue/'){
    await page.locator('.price').first().evaluate(el=>{el.textContent='Price: €33 · Duration: mutation test'});
    await page.waitForFunction(()=>document.querySelector('.price .remy-egp-equivalent')?.textContent.includes('EGP 1,944'),{timeout:3000}).catch(()=>errors.push('Tour detail EGP equivalent was not restored after the live price text changed'));
   }
   if(path.startsWith('/booking-tracking.html')){await page.waitForFunction(()=>!document.querySelector('#result').hidden,{timeout:5000});if(await page.locator('#statusPill').textContent()!=='Booking confirmed')errors.push(width+'px tracking page did not show the confirmed status');if(await page.locator('#resultReference').textContent()!=='RT-CI-TEST-1234')errors.push(width+'px tracking page did not show the requested booking reference');await page.locator('#langToggle').selectOption('ar');if(await page.locator('html').getAttribute('dir')!=='rtl')errors.push(width+'px tracking page Arabic direction toggle failed');}
   if(width===390&&path==='/'){
    
    await page.waitForFunction(()=>!!document.querySelector('.card[data-tour-slug="blue"] .remy-egp-equivalent'),{timeout:5000}).catch(()=>errors.push('Homepage did not display the EGP equivalent beside a EUR tour price'));
    const egpLabel=await page.locator('.card[data-tour-slug="blue"] .remy-egp-equivalent').first().textContent().catch(()=>'' );
    if(!egpLabel.includes('EGP 1,885'))errors.push('EUR-to-EGP conversion did not use the mocked rate: '+egpLabel);
    if(exchangeRateAttempts<2)errors.push('Currency loader did not retry after a temporary exchange-rate API failure');
    const regions=await page.locator('#cards .tour-region-group').evaluateAll(els=>els.map(el=>({region:el.dataset.region,cards:[...el.querySelectorAll('[data-tour-slug]')].map(card=>card.dataset.tourSlug)})));
    const allGrouped=regions.flatMap(group=>group.cards);
    if(!regions.some(group=>group.region==='dahab'&&group.cards.includes('blue')))errors.push('Dahab sea trip was not placed in the Dahab geographic collection: '+JSON.stringify(regions));
    if(new Set(allGrouped).size!==allGrouped.length)errors.push('A tour appears in more than one geographic collection');
    if(allGrouped.length!==await page.locator('#cards [data-tour-slug]').count())errors.push('Some rendered tours are not assigned to a geographic collection');
    if(!regions.some(group=>group.region==='egypt'))errors.push('Egypt destinations collection is missing');
    const groupSlugs=await page.locator('#cards [data-tour-slug]').evaluateAll(els=>els.map(el=>el.dataset.tourSlug).sort());
    const privateSlugs=await page.locator('#privateCards [data-tour-slug]').evaluateAll(els=>els.map(el=>el.dataset.tourSlug).sort());
    if(JSON.stringify(groupSlugs)!==JSON.stringify(privateSlugs))errors.push('Group and private sections do not contain the same published trips');
    if(!await page.locator('#private-tours').isVisible())errors.push('Separate private tours section is not visible');
    if(await page.locator('#privateCards [data-private-tour-id]').count()!==privateSlugs.length)errors.push('Private tour quote buttons are missing');
    const blueCard=page.locator('#cards .card[data-tour-slug="blue"]').first();
    if(await blueCard.locator('.tour-card-meta .tour-card-category').first().textContent()!=='sea')errors.push('Redesigned tour card did not show its category metadata');
    if(!(await blueCard.locator('.tour-card-duration').first().textContent()).includes('Full day'))errors.push('Redesigned tour card did not show its duration metadata');
    if(await blueCard.locator('.tour-card-actions .details-link').count()!==1||await blueCard.locator('.tour-card-actions [data-tour-id]').count()!==1)errors.push('Redesigned tour card must keep separate details and group enquiry actions');
    const incompleteCards=await page.locator('#cards .tour-region-cards .card').evaluateAll(cards=>cards.filter(card=>!card.querySelector('.photo img')||!card.querySelector('.cardbody h3')||!card.querySelector('.tour-card-category')||!card.querySelector('.tour-card-duration')||!card.querySelector('.price')||!card.querySelector('.details-link')||!card.querySelector('[data-tour-id]')).length);
    if(incompleteCards)errors.push('The redesigned catalogue contains '+incompleteCards+' incomplete group tour cards');
    await page.locator('#cards .card[data-tour-slug="blue"] [data-gallery-open]').click();
    const gallery=page.locator('#remyGalleryModal');
    await gallery.waitFor({state:'visible',timeout:3000});
    const initialCounter=await gallery.locator('.remy-gallery-counter').textContent();
    if(!initialCounter||!initialCounter.includes('/ 2'))errors.push('Photo gallery did not load all mocked tour images: '+initialCounter);
    await gallery.locator('.remy-gallery-arrow.next').click();
    const nextCounter=await gallery.locator('.remy-gallery-counter').textContent();
    if(!nextCounter||!nextCounter.startsWith('2 /'))errors.push('Photo gallery next control did not advance to image 2: '+nextCounter);
    await gallery.locator('[data-gallery-grid-toggle]').click();
    if(await gallery.locator('.remy-gallery-grid').isHidden())errors.push('Photo gallery all-images grid did not open');
    await gallery.locator('.remy-gallery-grid [data-gallery-pick="0"]').click();
    if(await gallery.locator('.remy-gallery-grid').isVisible())errors.push('Selecting a thumbnail did not return to the main image view');
    await page.keyboard.press('Escape');
    if(await gallery.isVisible())errors.push('Photo gallery did not close with Escape');
   
    await page.locator('#lang, .remy-language-control select').first().selectOption('ar');
    await page.waitForTimeout(300);
    const rtl=await page.evaluate(()=>({dir:document.documentElement.dir,lang:document.documentElement.lang}));
    if(rtl.dir!=='rtl'||rtl.lang!=='ar')errors.push('Arabic language switch failed: '+JSON.stringify(rtl));
   }
   if(width===1440&&path==='/admin.html'){
    await page.waitForFunction(()=>!document.getElementById('loginView').classList.contains('hidden'));
    await page.locator('#password').fill('wrong-ci-password');
    await page.locator('#loginForm button[type="submit"]').click();
    await page.waitForFunction(()=>document.getElementById('loginMsg').textContent==='Incorrect password.');
    await page.locator('#password').fill('ci-test-password');
    await page.locator('#loginForm button[type="submit"]').click();
    await page.waitForFunction(()=>!document.getElementById('dashboard').classList.contains('hidden'));
    if(!await page.locator('.booking-alert-panel').count()||!await page.locator('#enableBookingAlerts').isVisible())errors.push('Admin live booking alert controls are missing');
    await page.locator('[data-page="pages"]').click();
    await page.locator('#cmsLanguage').selectOption('ar');
    await page.waitForFunction(()=>document.getElementById('cmsTitle').value==='عنوان الصفحة');
    await page.locator('#cmsTitle').fill('اختبار حفظ الترجمة');
    await page.locator('#cmsDescription').fill('وصف تجريبي لحفظ الترجمة');
    await page.locator('#cmsIntro').fill('مقدمة تجريبية');
    await page.locator('#pageContentForm button[type="submit"]').click();
    await page.waitForFunction(()=>document.getElementById('cmsSaveMsg').textContent==='Translation saved.');
    if(!capturedPage||capturedPage.title!=='اختبار حفظ الترجمة'||capturedPage.language!=='ar')errors.push('CMS translation editor did not submit the expected Arabic page data');
    const preview=await page.locator('#cmsPreviewTitle').textContent();
    if(preview!=='اختبار حفظ الترجمة')errors.push('CMS live preview did not update with the edited title');
    await page.locator('#runCoverageAudit').click();
    await page.waitForFunction(()=>document.getElementById('coverageRunStatus').textContent.includes('Audited 2 pages for ar'));
    if(await page.locator('#coverageTable tbody tr').count()!==2)errors.push('Translation coverage audit did not render all Arabic page rows');
    if(!(await page.locator('#coverageTable').textContent()).includes('full content'))errors.push('Translation coverage audit did not identify missing translated fields');
    await page.locator('#coverageLanguage').selectOption('en');
    if(await page.locator('#coverageTable tbody tr').count()!==1)errors.push('Translation coverage language filter did not update the page list');
   }
   if(width===1440&&path==='/'){
    await page.evaluate(()=>{window.open=()=>({opener:null,location:{set href(value){window.__testWhatsAppUrl=value}}});document.getElementById('modal').classList.add('open');document.querySelector('#bookingForm [name="experience"]').value='Blue Hole test booking'});
    await page.locator('#bookingForm [name="name"]').fill('CI Test Guest');
    await page.locator('#bookingForm [name="contact"]').fill('ci-test@example.com');
    await page.locator('#bookingForm [name="nationality"]').selectOption('British');
    await page.locator('#bookingForm [name="date"]').fill('2027-01-10');
    await page.locator('#bookingForm button[type="submit"]').click();
    await page.waitForFunction(()=>!document.querySelector('#bookingConfirmation').hidden&&!!document.querySelector('#bookingConfirmationCode').textContent);
    const wa=await page.evaluate(()=>window.__testWhatsAppUrl||'');
    if(!capturedBooking||capturedBooking.name!=='CI Test Guest'||capturedBooking.contact!=='ci-test@example.com'||capturedBooking.nationality!=='British'||!String(capturedBooking.service||'').includes('Blue Hole test booking')||Number(capturedBooking.guests)!==2||!String(capturedBooking.notes||'').includes('GROUP TOUR'))errors.push('Group booking payload mismatch: '+JSON.stringify(capturedBooking));
    if(wa)errors.push('Website booking unexpectedly redirected to WhatsApp');
    if(await page.locator('#bookingConfirmation').isHidden()||!await page.locator('#bookingConfirmationCode').textContent())errors.push('On-site booking confirmation and reference were not displayed');
    await page.evaluate(()=>document.getElementById('modal').classList.remove('open'));
    await page.locator('#privateCards [data-private-tour-id="blue"]').click();
    if(await page.locator('#privateBookingBanner').isHidden())errors.push('Private booking did not display its tailored quote explanation');
    const privateGuests=page.locator('#bookingForm [name="travellers"]');
    await privateGuests.selectOption('4');
    const quoteText=await page.locator('#privateQuoteMessage').textContent();
    if(!quoteText||!quoteText.includes('160')||!quoteText.includes('EUR'))errors.push('Private group price estimate did not update for the selected party size: '+quoteText);
    await page.locator('#bookingForm [name="name"]').fill('CI Private Guest');
    await page.locator('#bookingForm [name="contact"]').fill('+201554185751');
    await page.locator('#bookingForm [name="nationality"]').selectOption('German');
    await page.locator('#bookingForm [name="date"]').fill('2027-01-11');
    await page.locator('#bookingForm button[type="submit"]').click();
    await page.waitForFunction(()=>!document.querySelector('#bookingConfirmation').hidden&&!!document.querySelector('#bookingConfirmationCode').textContent);
    if(!capturedBooking||capturedBooking.nationality!=='German'||Number(capturedBooking.guests)!==4||!String(capturedBooking.notes||'').includes('PRIVATE TOUR'))errors.push('Private booking payload mismatch: '+JSON.stringify(capturedBooking)+'; quote='+quoteText);
   }
   if(path==='/'&&width<=900){
    const menu=page.locator('#menu');if(width<=700)await menu.tap();else await menu.click();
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
     const dock=page.locator('.mobile-booking');if(!await dock.isVisible())errors.push('Mobile booking dock is missing at '+width+'px');
     const dockHeight=await dock.locator('a').first().evaluate(el=>el.getBoundingClientRect().height);
     if(dockHeight<44)errors.push('Mobile booking dock touch target is too small at '+width+'px: '+dockHeight);
     await menu.tap();
    }else await menu.click();
    if(await menu.getAttribute('aria-expanded')!=='false')errors.push('Mobile navigation did not close at '+width+'px');
    if(width<=700)await page.locator('#languageToggle').tap();else await page.locator('#languageToggle').click();
    const bounds=await page.locator('#languageMenu').boundingBox();
    if(!bounds||bounds.x<0||bounds.x+bounds.width>width+1)errors.push('Language menu is clipped off-screen at '+width+'px: '+JSON.stringify(bounds));
    if(width<=700)await page.locator('#languageToggle').tap();else await page.locator('#languageToggle').click();
   }
   const state=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,h1:!!document.querySelector('h1'),lang:document.documentElement.lang,title:document.title,readyState:document.readyState,languageControl:!!document.querySelector('#lang,.remy-language-control select'),identityStylesheet:[...document.styleSheets].some(x=>(x.href||'').includes('remy-identity.css')),scripts:[...document.scripts].map(s=>s.getAttribute('src')).filter(Boolean),htmlTail:document.documentElement.outerHTML.slice(-500),overflowElements:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1||r.left< -1}).slice(0,12).map(e=>({tag:e.tagName,id:e.id,cls:String(e.className).slice(0,80),left:Math.round(e.getBoundingClientRect().left),right:Math.round(e.getBoundingClientRect().right),width:Math.round(e.getBoundingClientRect().width)}))}));
   const overflow=Math.max(state.scrollWidth,state.bodyWidth)-state.width;
   if(!response||response.status()>=400)errors.push(path+' '+width+'px: HTTP '+(response?.status()||'no response'));
   if(overflow>8)errors.push(path+' '+width+'px: horizontal overflow '+overflow+'px');
   if(path!=='/admin.html'&&!state.h1)errors.push(path+' '+width+'px: missing H1');
   if(path!=='/admin.html'&&!state.languageControl)errors.push(path+' '+width+'px: missing language selector');
   if(!state.identityStylesheet)errors.push(path+' '+width+'px: REMY identity stylesheet did not load');
   results.push({path,viewport:width,...state,overflow});
  }catch(e){errors.push(path+' '+width+'px: '+e.message)}
 }
 await page.close();
}
await browser.close();
console.log(JSON.stringify({tested:results.length,results,errors,failedRequests},null,2));
if(errors.length)process.exit(1);

import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true});
const cases=['/','/guides/','/guides/blue-hole-abu-galum/','/tours/blue/','/admin.html'];
const errors=[],results=[];
for(const width of [390,1440]){
 const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1});\n let capturedBooking=null;
 page.on('pageerror',e=>errors.push(width+'px '+page.url()+': '+e.message));
 page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('net::ERR_FAILED')&&!m.text().includes('401 (Unauthorized)'))errors.push(width+'px console '+page.url()+': '+m.text())});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.startsWith('/api/')){
   let data={};
   if(url.pathname==='/api/site-settings/public')data={settings:{defaultLanguage:'en'}};\n   else if(url.pathname==='/api/bookings'){capturedBooking=JSON.parse(route.request().postData()||'{}');data={ok:true,bookingCode:'RT-CI-TEST'}};
   else if(url.pathname==='/api/tours')data={tours:[]};
   else if(url.pathname==='/api/pages'){const slug=url.searchParams.get('slug')||'home';data={page:{page_key:slug,language:url.searchParams.get('lang')||'en',title:'اختبار الصفحة | REMY TRAVELS',description:'وصف تجريبي للصفحة باللغة العربية.',intro:'مقدمة تجريبية باللغة العربية لاختبار اتجاه الصفحة.',body:slug.startsWith('guide-')?'فقرة عربية تجريبية للاختبار.':''}}}
   else data={error:'Mocked API response'};
   const status=url.pathname==='/api/me'?401:200;
   await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});return;
  }
  if(url.origin!=='http://127.0.0.1:4173'){await route.abort();return}
  await route.continue();
 });
 for(const path of cases){
  try{
   const response=await page.goto('http://127.0.0.1:4173'+path,{waitUntil:'domcontentloaded',timeout:20000});
   await page.waitForTimeout(700);
   if(width===390&&path==='/'){
    await page.locator('#lang, .remy-language-control select').first().selectOption('ar');
    await page.waitForTimeout(300);
    const rtl=await page.evaluate(()=>({dir:document.documentElement.dir,lang:document.documentElement.lang}));
    if(rtl.dir!=='rtl'||rtl.lang!=='ar')errors.push('Arabic language switch failed: '+JSON.stringify(rtl));
   }
   if(width===1440&&path==='/'){
    await page.evaluate(()=>{window.open=()=>({opener:null,location:{set href(value){window.__testWhatsAppUrl=value}}});document.getElementById('modal').classList.add('open');document.querySelector('#bookingForm [name="experience"]').value='Blue Hole test booking'});
    await page.locator('#bookingForm [name="name"]').fill('CI Test Guest');
    await page.locator('#bookingForm [name="contact"]').fill('ci-test@example.com');
    await page.locator('#bookingForm [name="date"]').fill('2027-01-10');
    await page.locator('#bookingForm button[type="submit"]').click();
    await page.waitForFunction(()=>document.querySelector('#bookingForm button[type="submit"]').textContent.includes('Request saved'));
    const wa=await page.evaluate(()=>window.__testWhatsAppUrl||'');
    if(!capturedBooking||capturedBooking.name!=='CI Test Guest'||capturedBooking.contact!=='ci-test@example.com'||capturedBooking.service!=='Blue Hole test booking')errors.push('Booking form did not submit the expected booking payload');
    if(!wa.startsWith('https://wa.me/'))errors.push('Booking success did not prepare the WhatsApp handoff');
   }
   const state=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,h1:!!document.querySelector('h1'),lang:document.documentElement.lang,languageControl:!!document.querySelector('#lang,.remy-language-control select'),scripts:[...document.scripts].map(s=>s.getAttribute('src')).filter(Boolean),overflowElements:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1||r.left< -1}).slice(0,12).map(e=>({tag:e.tagName,id:e.id,cls:String(e.className).slice(0,80),left:Math.round(e.getBoundingClientRect().left),right:Math.round(e.getBoundingClientRect().right),width:Math.round(e.getBoundingClientRect().width)}))}));
   const overflow=Math.max(state.scrollWidth,state.bodyWidth)-state.width;
   if(!response||response.status()>=400)errors.push(path+' '+width+'px: HTTP '+(response?.status()||'no response'));
   if(overflow>8)errors.push(path+' '+width+'px: horizontal overflow '+overflow+'px');
   if(path!=='/admin.html'&&!state.h1)errors.push(path+' '+width+'px: missing H1');
   if(path!=='/admin.html'&&!state.languageControl)errors.push(path+' '+width+'px: missing language selector');
   results.push({path,viewport:width,...state,overflow});
  }catch(e){errors.push(path+' '+width+'px: '+e.message)}
 }
 await page.close();
}
await browser.close();
console.log(JSON.stringify({tested:results.length,results,errors},null,2));
if(errors.length)process.exit(1);

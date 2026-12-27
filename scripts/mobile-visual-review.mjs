import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const base='http://127.0.0.1:4173';
const out=join(process.cwd(),'artifacts','responsive');
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const failures=[];
const results=[];
for(const width of [390,768,1440]){
  const mobile=width<=700;
  const context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile});
  const page=await context.newPage();
  let loggedIn=false;
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url());
    const method=route.request().method();
    let status=200,data={};
    if(url.pathname==='/api/me') { status=loggedIn?200:401; data=loggedIn?{ok:true,user:{role:'admin'}}:{error:'Authentication required'}; }
    else if(url.pathname==='/api/login'&&method==='POST'){loggedIn=true;data={ok:true};}
    else if(url.pathname==='/api/site-settings/public') data={settings:{defaultLanguage:'en',homeVideoEnabled:false}};
    else if(url.pathname==='/api/site-settings') data={settings:{defaultLanguage:'en',siteTitle:'REMY TRAVELS'}};
    else if(url.pathname==='/api/tours'||url.pathname==='/api/tours/manage') data={tours:[{slug:'blue',name:'Blue Hole & Abu Galum',category:'sea',price:'€55',duration:'Full day',active:1,image_urls:'[]',private_pricing:'[]'}]};
    else if(url.pathname==='/api/exchange-rate') data={base:'EUR',quote:'EGP',rate:58.9};
    else if(url.pathname==='/api/pages/coverage') data={languages:['en'],expected_page_count:57,expected_cell_count:57,cms_record_count:1,summary:{source:57},pages:[]};
    else if(url.pathname==='/api/pages/manage') data={pages:[]};
    else if(url.pathname==='/api/bookings') data={bookings:[]};
    else if(url.pathname==='/api/service-requests') data={requests:[]};
    else data={ok:true,settings:{},tours:[],bookings:[],requests:[],pages:[]};
    await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  });
  page.on('pageerror',e=>failures.push(`${width}px ${page.url()} ${e.message}`));
  await page.goto(base+'/',{waitUntil:'domcontentloaded'});
  await page.waitForTimeout(900);
  const grid=page.locator('.category-hub .destination-grid');
  if(await grid.count()){
    await grid.scrollIntoViewIfNeeded();
    // Let reveal-up entrance animations finish before judging text visibility.\n    await page.waitForTimeout(900);
    const cards=page.locator('.category-hub .destination-grid > .destination-card');
    const count=await cards.count();
    const gridMetrics=await grid.evaluate(el=>{const s=getComputedStyle(el),r=el.getBoundingClientRect();return {rect:{left:r.left,right:r.right,top:r.top+scrollY,bottom:r.bottom+scrollY,width:r.width,height:r.height},display:s.display,gridTemplateColumns:s.gridTemplateColumns,gridTemplateRows:s.gridTemplateRows,gridAutoRows:s.gridAutoRows,rowGap:s.rowGap,columnGap:s.columnGap,alignContent:s.alignContent,alignItems:s.alignItems,gridAutoFlow:s.gridAutoFlow,boxSizing:s.boxSizing};});
    const boxes=[];
    for(let i=0;i<count;i++){
      const data=await cards.nth(i).evaluate(el=>{
        const r=el.getBoundingClientRect(),t=el.querySelector('.destination-title'),tr=t?.getBoundingClientRect(),s=t?getComputedStyle(t):null;
        const g=getComputedStyle(el);return {name:t?.textContent?.trim()||'',left:r.left,right:r.right,top:r.top+scrollY,bottom:r.bottom+scrollY,width:r.width,height:r.height,gridRow:g.gridRow,gridColumn:g.gridColumn,minHeight:g.minHeight,computedHeight:g.height,margin:g.margin,transform:g.transform,boxSizing:g.boxSizing,titleVisible:!!t&&s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>=0.98&&s.transform==='none'&&tr.width>0&&tr.height>0,titleInside:!!t&&tr.left>=r.left-1&&tr.right<=r.right+1&&tr.top>=r.top-1&&tr.bottom<=r.bottom+1};
      });
      boxes.push(data);
      if(!data.name||!data.titleVisible||!data.titleInside) failures.push(`${width}px destination title missing/hidden/clipped: ${JSON.stringify(data)}`);
      if(data.left < -1 || data.right > width+1) failures.push(`${width}px destination card outside viewport: ${JSON.stringify(data)}`);
      for(const previous of boxes.slice(0,-1)){const overlapsHorizontally=data.left<previous.right-2&&data.right>previous.left+2;const overlapsVertically=data.top<previous.bottom-2&&data.bottom>previous.top+2;if(overlapsHorizontally&&overlapsVertically)failures.push(`${width}px destination cards overlap: ${JSON.stringify({grid:gridMetrics,cards:[previous,data]})}`);}
    }
    if(count!==13) failures.push(`${width}px expected 13 destination and booking service tiles, found ${count}`);
    await page.screenshot({path:join(out,`home-destinations-chromium-${width}.png`),animations:'disabled'});
    results.push({width,page:'home destinations',cards:count,names:boxes.map(x=>x.name)});
  } else failures.push(`${width}px destination grid not found`);

  await page.goto(base+'/admin.html',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('#loginView:not(.hidden)',{timeout:10000});
  await page.locator('#password').fill('ci-test-password');
  await page.locator('#loginForm button[type="submit"]').click({force:true});
  await page.waitForFunction(()=>!document.getElementById('dashboard').classList.contains('hidden'),{timeout:10000});
  await page.waitForTimeout(350);
  const header=await page.locator('.topbar').evaluate(el=>{
    const r=el.getBoundingClientRect(),c=el.querySelector('.crumb'),cr=c?.getBoundingClientRect(),logout=el.querySelector('#logout'),lr=logout?.getBoundingClientRect();
    return {left:r.left,right:r.right,width:r.width,crumb:c?.textContent?.trim(),crumbLeft:cr?.left,crumbRight:cr?.right,logoutLeft:lr?.left,logoutRight:lr?.right,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};
  });
  if(header.left < -1 || header.right > width+1 || header.scrollWidth>header.clientWidth+2 || header.crumbRight>header.logoutLeft+2) failures.push(`${width}px admin topbar collision/overflow: ${JSON.stringify(header)}`);
  await page.screenshot({path:join(out,`admin-chromium-${width}.png`),fullPage:false,animations:'disabled'});
  results.push({width,page:'admin header',header});
  await context.close();
}
await browser.close();
console.log(JSON.stringify({results,failures},null,2));
if(failures.length) process.exit(1);

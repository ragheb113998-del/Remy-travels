import { chromium, firefox, webkit } from 'playwright';
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.cwd();
const catalog = JSON.parse(readFileSync(join(root, 'tour-catalog.json'), 'utf8')).filter(t => t.active !== false);
const fixtureImage = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><rect width="800" height="500" fill="#174747"/></svg>');
const fixtureTours = catalog.map(t => ({ ...t, image_urls: JSON.stringify([fixtureImage]), private_pricing: '[]' }));
const collect = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const full = join(dir, entry.name);
  if (entry.isDirectory()) return collect(full);
  return entry.isFile() && entry.name === 'index.html'
    ? ['/' + relative(root, full).split(sep).join('/').replace(/index\.html$/, '')] : [];
});
const pages = [...new Set(['/', '/admin.html', '/booking-tracking.html', ...collect(join(root, 'tours')), ...collect(join(root, 'guides'))])];
// Representative mobile, tablet, and desktop widths. The focused smoke suite separately covers narrow phones and intermediate sizes.
const viewports = [390, 768, 1440];
const browserName = process.env.REMY_BROWSER || 'chromium';
const browserType = { chromium, firefox, webkit }[browserName];
if (!browserType) throw new Error('REMY_BROWSER must be chromium, firefox, or webkit');
const browser = await browserType.launch({ headless: true });
const failures = [];
const totals = { pages: pages.length, viewports: viewports.length, pageViewportPairs: 0, checks: 0, renderedGroupCards: 0, renderedPrivateCards: 0, adminViewportRuns: 0 };
const samples = [];
mkdirSync(join(root, 'artifacts', 'responsive'), { recursive: true });

for (const width of viewports) {
  const isMobile = width <= 700;
  const context = await browser.newContext({ viewport: { width, height: 960 }, deviceScaleFactor: isMobile ? 2 : 1, ...(browserName === 'firefox' ? {} : { isMobile, hasTouch: isMobile }) });
  const page = await context.newPage();
  page.on('pageerror', error => failures.push({ width, page: page.url(), issue: 'pageerror', detail: error.message }));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) {
      let status = 200, body = {};
      if (url.pathname === '/api/me') { status = 401; body = { error: 'Authentication required' }; }
      else if (url.pathname === '/api/login') body = { ok: true };
      else if (url.pathname === '/api/tours') body = { tours: fixtureTours };
      else if (url.pathname === '/api/tours/manage') body = { tours: fixtureTours };
      else if (url.pathname === '/api/bookings') body = { bookings: [] };
      else if (url.pathname === '/api/service-requests') body = { requests: [] };
      else if (url.pathname === '/api/pages/coverage') body = { languages: ['en'], expected_page_count: 57, expected_cell_count: 57, cms_record_count: 1, summary: { source: 57 }, pages: [] };
      else if (url.pathname === '/api/pages/manage') body = { pages: [] };
      else if (url.pathname === '/api/site-settings') body = { settings: { defaultLanguage: 'en', siteTitle: 'REMY TRAVELS' } };
      else if (url.pathname === '/api/site-settings/public') body = { settings: { defaultLanguage: 'en', homeVideoEnabled: false } };
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      return;
    }
    if (url.origin !== 'http://127.0.0.1:4173') { await route.abort(); return; }
    await route.continue();
  });

  for (const path of pages) {
    totals.pageViewportPairs++;
    totals.checks++;
    try {
      const response = await page.goto('http://127.0.0.1:4173' + path, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await page.waitForTimeout(180);
      // Bring homepage destination tiles into the viewport so reveal animations are exercised before visibility assertions.
      if (path === '/' && width <= 700) {
        // Wait for the destination hub to become layout-visible before scrolling; a hidden
        // element makes Playwright's stability-based scroll helper time out on slow CI workers.
        await page.waitForFunction(() => {
          const grid = document.querySelector('.destination-grid');
          if (!grid) return false;
          const style = getComputedStyle(grid), rect = grid.getBoundingClientRect();
          return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
        }, null, { timeout: 10000 });
        await page.locator('.destination-grid').evaluate(el => el.scrollIntoView({ block: 'center' }));
        await page.waitForTimeout(750);
      }
      // External stylesheets can finish loading after DOMContentLoaded on slower CI workers.
      // Wait for the REMY identity stylesheet before evaluating responsive layout.
      await page.waitForFunction(() => [...document.querySelectorAll('link[rel="stylesheet"]')]
        .some(link => (link.href.includes('remy-home-identity.css') || link.href.includes('remy-identity.css')) && Boolean(link.sheet)), null, { timeout: 5000 }).catch(() => {});
      if (path === '/') {
        const heroImage = page.locator('main#home .hero-visual img');
        if (await heroImage.count()) {
          await page.waitForFunction(() => {
            const image = document.querySelector('main#home .hero-visual img');
            return !!image && image.complete && image.naturalWidth > 0;
          }, null, { timeout: 12000 }).catch(async () => {
            const imageState = await heroImage.evaluate(img => ({
              src: img.currentSrc || img.src,
              complete: img.complete,
              naturalWidth: img.naturalWidth,
              naturalHeight: img.naturalHeight,
              fallbackApplied: img.dataset.remyFallbackApplied === 'true'
            }));
            failures.push({ width, page: path, issue: 'hero-image-load', detail: JSON.stringify(imageState) });
          });
        } else {
          failures.push({ width, page: path, issue: 'hero-image-missing', detail: 'Homepage hero image element was not found' });
        }
      }
      if (!response || response.status() >= 400) failures.push({ width, page: path, issue: 'http', detail: response?.status() ?? 'no response' });
      const state = await page.evaluate(() => {
        const visible = el => { const s = getComputedStyle(el), r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) !== 0 && r.width > 0 && r.height > 0; };
        const box = el => { const r = el.getBoundingClientRect(); return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, width:r.width, height:r.height }; };
        const controls = [...document.querySelectorAll('a[href],button,[role="button"],input,select,textarea')].filter(visible);
        const insideHorizontalScroller = el => {
          for (let parent=el.parentElement; parent && parent!==document.body; parent=parent.parentElement) {
            const style=getComputedStyle(parent);
            if ((style.overflowX==='auto' || style.overflowX==='scroll') && parent.scrollWidth>parent.clientWidth+1) return true;
          }
          return false;
        };
        const cards = [...document.querySelectorAll('#cards .card[data-tour-slug],#privateCards .card[data-tour-slug],.guide-card,.tour-card')].filter(visible);
        // Count all destination tiles; opacity may briefly be zero before their reveal animation completes.
        const destinationCards = [...document.querySelectorAll('.destination-grid>.destination-card:not([data-service-interest])')];
        const layoutVisible = el => { const s=getComputedStyle(el), r=el.getBoundingClientRect(); return s.display!=='none' && s.visibility!=='hidden' && r.width>0 && r.height>0; };
        const destinationCardOverlaps = [];
        for(let i=0;i<destinationCards.length;i++) for(let j=i+1;j<destinationCards.length;j++) {
          const a=box(destinationCards[i]), b=box(destinationCards[j]);
          if(a.left<b.right-2 && a.right>b.left+2 && a.top<b.bottom-2 && a.bottom>b.top+2) destinationCardOverlaps.push([i,j]);
        }
        const hiddenDestinationTitles = destinationCards.filter(card => {
          const title=card.querySelector('.destination-title');
          if(!title || !layoutVisible(title) || !title.textContent.trim()) return true;
          const c=box(card), t=box(title);
          return t.left<c.left-1 || t.right>c.right+1 || t.top<c.top-1 || t.bottom>c.bottom+1;
        }).length;
        const cardOverlaps = [];
        for (let i=0;i<cards.length;i++) for(let j=i+1;j<cards.length;j++) {
          if(cards[i].parentElement!==cards[j].parentElement) continue;
          const a=box(cards[i]), b=box(cards[j]);
          if(a.left<b.right-2 && a.right>b.left+2 && a.top<b.bottom-2 && a.bottom>b.top+2) cardOverlaps.push([i,j]);
        }
        const clippedHeadings = [...document.querySelectorAll('h1,h2,h3,.hero-banner-title')].filter(visible).filter(el => el.scrollWidth > el.clientWidth + 3).length;
        const clippedControls = controls.filter(el => !insideHorizontalScroller(el)).map(el => ({ text:(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0,60), ...box(el) })).filter(c => c.left < -2 || c.right > innerWidth + 2 || c.width < 1 || c.height < 1);
        const navSelectors = ['.nav .brand','.nav .links','.nav .navright','.nav .menu'];
        const navNodes = navSelectors.map(selector => ({selector,el:document.querySelector(selector)})).filter(item => item.el && visible(item.el));
        const navItems = navNodes.map(({selector,el}) => ({selector,...box(el)}));
        const navOverlaps = [];
        for(let i=0;i<navNodes.length;i++) for(let j=i+1;j<navNodes.length;j++) {
          const a=navNodes[i],b=navNodes[j];
          // A control nested inside its own navigation container is not an overlap.
          if(a.el.contains(b.el) || b.el.contains(a.el)) continue;
          const ar=box(a.el),br=box(b.el);
          if(ar.left<br.right-3 && ar.right>br.left+3 && ar.top<br.bottom-3 && ar.bottom>br.top+3) navOverlaps.push([a.selector,b.selector]);
        }
        return { title:document.title.trim(), h1:[...document.querySelectorAll('h1')].some(visible), width:innerWidth,
          scrollWidth:document.documentElement.scrollWidth, bodyWidth:document.body.scrollWidth,
          identity:[...document.styleSheets].some(s=>{const href=s.href||'';return href.includes('remy-home-identity.css')||href.includes('remy-identity.css')}),
          tourIdentity:[...document.styleSheets].some(s=>(s.href||'').includes('remy-identity.css')),
          tourHeroHasPhoto:Boolean(document.querySelector('main .hero .photo')),
          tourHeroBeforeContent:(()=>{const hero=document.querySelector('main .hero:has(.photo)');return hero?getComputedStyle(hero,'::before').content:null})(),
          tourHeroAfterContent:(()=>{const hero=document.querySelector('main .hero:has(.photo)');return hero?getComputedStyle(hero,'::after').content:null})(),
          controls, clippedControls, clippedHeadings, navItems, navOverlaps, cardCount:cards.length, cardOverlaps,
          destinationCardCount:destinationCards.length, destinationCardOverlaps, hiddenDestinationTitles,
          groupCards:document.querySelectorAll('#cards .card[data-tour-slug]').length,
          privateCards:document.querySelectorAll('#privateCards .card[data-tour-slug]').length };
      });
      const issue = (name, detail) => failures.push({ width, page:path, issue:name, detail });
      if (!state.title) issue('missing-title','Document title is empty');
      if (path !== '/admin.html' && !state.h1) issue('missing-h1','No visible H1');
      // The homepage uses the shared REMY identity system. The new /tours/ directory and category pages intentionally use their own self-contained editorial stylesheets.
      if (path === '/' && !state.identity) issue('identity-css','REMY identity stylesheet not detected on homepage');
      if(path.startsWith('/tours/') && state.tourIdentity && state.tourHeroHasPhoto){
        if(state.tourHeroBeforeContent!=='none' || state.tourHeroAfterContent!=='none') issue('tour-hero-decoration-cls',`Tour hero pseudo-elements must be suppressed to prevent layout shifts (before=${state.tourHeroBeforeContent}, after=${state.tourHeroAfterContent})`);
      }
      const overflow=Math.max(state.scrollWidth,state.bodyWidth)-width;
      if(overflow>2) issue('horizontal-overflow',overflow+'px');
      if(state.clippedControls.length) issue('offscreen-controls',JSON.stringify(state.clippedControls.slice(0,5)));
      if(state.clippedHeadings) issue('clipped-heading-text',state.clippedHeadings+' headings exceed their own content box');
      if(state.navOverlaps.length) issue('navigation-overlap',JSON.stringify(state.navOverlaps));
      if(state.cardOverlaps.length) issue('overlapping-cards',JSON.stringify(state.cardOverlaps.slice(0,5)));
      if(path==='/' && width<=700){
        if(state.destinationCardCount!==10) issue('destination-card-count',`Expected 10 destination tiles, received ${state.destinationCardCount}`);
        if(state.destinationCardOverlaps.length) issue('destination-card-overlap',JSON.stringify(state.destinationCardOverlaps.slice(0,5)));
        if(state.hiddenDestinationTitles) issue('destination-title-visibility',`${state.hiddenDestinationTitles} destination titles are hidden, empty, or outside their cards`);
      }
      // Capture catalogue cards only when the destination-selection flow has exposed them.
      // Some homepage states intentionally keep the catalogue collapsed until a destination is chosen.
      if (path === '/' && [390,768].includes(width)) {
        const catalogue = page.locator('#cards');
        if (await catalogue.count()) {
          const visible = await catalogue.evaluate(el => {
            const r=el.getBoundingClientRect(), s=getComputedStyle(el);
            return s.display!=='none' && s.visibility!=='hidden' && r.width>0 && r.height>0;
          });
          if (visible) {
            await catalogue.evaluate(el => el.scrollIntoView({block:'center'}));
            await page.waitForTimeout(250);
            await page.screenshot({ path:join(root,'artifacts','responsive',`home-tour-cards-${browserName}-${width}.png`), fullPage:false, animations:'disabled' });
          }
        }
      }
      if (path.startsWith('/tours/') && [390,768].includes(width) && await page.locator('.booking-options').count()) {
        await page.locator('.hero').evaluate(el => el.scrollIntoView({block:'start'}));
        await page.waitForTimeout(150);
        await page.screenshot({ path:join(root,'artifacts','responsive',`tour-detail-${path.split('/').filter(Boolean).pop()}-${browserName}-${width}.png`), fullPage:true, animations:'disabled' });
        if (width <= 700) {
          const unified = await page.locator('.booking-options-unified').count();
          if (unified) {
            // Unified request pages intentionally offer one in-page request action, not
            // separate group/private links; validate that real primary action instead.
            const requestLink = page.locator('.booking-options-unified a.btn').first();
            const state = await requestLink.evaluate(el => {
              const r=el.getBoundingClientRect(), s=getComputedStyle(el);
              return {visible:s.display!=='none' && r.width>0 && r.height>0,href:el.getAttribute('href'),left:r.left,right:r.right};
            }).catch(()=>null);
            if (!state || !state.visible || !state.href || state.left < -1 || state.right > width+1) {
              issue('unified-mobile-booking-action', JSON.stringify(state));
            }
          } else {
            await page.waitForFunction(() => {
              const bar = document.querySelector('.tour-mobile-actions');
              return !!bar && bar.querySelectorAll('a').length === 2;
            }, null, { timeout: 5000 }).catch(() => {});
            const mobileActions = await page.locator('.tour-mobile-actions').evaluate(el => {
              const r=el.getBoundingClientRect(), s=getComputedStyle(el);
              return {display:s.display,position:s.position,left:r.left,right:r.right,bottom:r.bottom,height:r.height,links:[...el.querySelectorAll('a')].map(a=>({text:a.textContent.trim(),href:a.getAttribute('href'),rect:(()=>{const x=a.getBoundingClientRect();return {left:x.left,right:x.right,top:x.top,bottom:x.bottom}})()}))};
            }).catch(()=>null);
            if (!mobileActions || mobileActions.display==='none' || mobileActions.position!=='fixed' || mobileActions.left < -1 || mobileActions.right > width+1 || mobileActions.links.length !== 2 || mobileActions.links.some(a=>!a.href || a.rect.left < -1 || a.rect.right > width+1)) {
              issue('tour-mobile-booking-actions', JSON.stringify(mobileActions));
            }
          }
        }
      }
      if(path==='/' && width===320) samples.push({path,width,overflow,renderedCards:state.cardCount});
      if(path==='/') {
        const sections = await page.locator('.destination-grid .destination-card:not([data-service-interest])').count();
        const serviceSections = await page.locator('.destination-grid .destination-card[data-service-interest]').count();
        // Capture the actual destination tiles in the viewport so CI artifacts support visual review,
        // rather than only showing the top-of-homepage hero.
        if ([320, 360, 390, 414, 768].includes(width)) {
          const destinationGrid = page.locator('.category-hub .destination-grid');
          if (await destinationGrid.count()) {
            await destinationGrid.scrollIntoViewIfNeeded();
            await page.waitForTimeout(120);
            await page.screenshot({
              path:join(root,'artifacts','responsive',`home-destinations-${browserName}-${width}.png`),
              fullPage:false,
              animations:'disabled'
            });
          }
        }
        const sharedCatalogue = await page.locator('#cards').count() === 1;
        const duplicatePrivateCatalogue = await page.locator('#privateCards, #private-tours').count() > 0;
        const bookingMode = page.locator('#bookingModeChoice');
        const privateOption = await bookingMode.locator('option[value="private"]').count();
        if (sections !== 10) issue('homepage-section-count',`Expected nine destinations plus Tour Packages (10 tiles), received ${sections}`);
        if (serviceSections !== 3) issue('homepage-service-card-count',`Expected three service booking cards, received ${serviceSections}`);
        if (!sharedCatalogue || duplicatePrivateCatalogue) issue('catalogue-structure','Homepage must use one shared live tour catalogue, not a duplicate private list');
        if (await bookingMode.count() !== 1 || privateOption !== 1 || await page.locator('#privateBookingBanner').count() !== 1) issue('private-booking-flow','Group/private choice and tailored quote must remain in the shared booking form');
        totals.renderedGroupCards = Math.max(totals.renderedGroupCards, sections);
        totals.renderedPrivateCards = 0;
        if ([390,768,1440].includes(width)) {
          await page.screenshot({ path:join(root,'artifacts','responsive',`home-${browserName}-${width}.png`), fullPage:false, animations:'disabled' });
        }
      }
    } catch(error) { failures.push({width,page:path,issue:'navigation-or-evaluation',detail:error.message}); }
  }

  // Exercise the real admin navigation at every viewport, not just the desktop login screen.
  try {
    await page.goto('http://127.0.0.1:4173/admin.html',{waitUntil:'domcontentloaded',timeout:20000});
    await page.locator('#password').fill('responsive-ci-test');
    await page.locator('#loginForm button[type="submit"]').click();
    await page.waitForFunction(()=>!document.getElementById('dashboard').classList.contains('hidden'),{timeout:6000});
    const tabs=await page.locator('.sidebar [data-page]').evaluateAll(els=>els.map(el=>el.dataset.page));
    if(!tabs.length) failures.push({width,page:'/admin.html',issue:'admin-navigation-missing',detail:'No dashboard navigation tabs'});
    for(const tab of tabs) {
      const button=page.locator('.sidebar [data-page="'+tab+'"]');
      await button.click();
      const panel=page.locator('#page-'+tab);
      const active=await panel.count() && await panel.evaluate(el=>el.classList.contains('active'));
      if(!active) failures.push({width,page:'/admin.html',issue:'admin-tab-not-open',detail:tab});
      // The admin navigation is a horizontally scrollable rail on small screens.
      // Scroll that rail explicitly; scrollIntoView alone can leave the last tab clipped
      // when scroll-snap and the trailing swipe cue are present.
      await button.evaluate(el=>{
        let rail=el.parentElement;
        while(rail && rail!==document.body){
          const style=getComputedStyle(rail);
          if((style.overflowX==='auto'||style.overflowX==='scroll')&&rail.scrollWidth>rail.clientWidth+1){
            // Temporarily disable snap while bringing the selected tab fully into view.
            // Snap-to-start can otherwise defer the final scroll position until a later frame.
            const previousSnap=rail.style.scrollSnapType;
            rail.style.scrollSnapType='none';
            const item=el.getBoundingClientRect(), viewport=rail.getBoundingClientRect();
            const delta=item.right>viewport.right ? item.right-viewport.right+12 : item.left<viewport.left ? item.left-viewport.left-12 : 0;
            if(delta) rail.scrollLeft+=delta;
            rail.style.scrollSnapType=previousSnap;
            break;
          }
          rail=rail.parentElement;
        }
      });
      await page.waitForTimeout(80);
      if(width<=700) {
        const cue=await page.locator('.sidebar').evaluate(sidebar=>{
          const indicator=sidebar.querySelector('.mobile-nav-cue');
          const style=indicator?getComputedStyle(indicator):null;
          const rail=sidebar.querySelector('.nav');
          const rect=indicator?.getBoundingClientRect();
          return {position:style?.position,content:indicator?.textContent,display:style?.display,
            pointerEvents:style?.pointerEvents,visible:!!rect&&rect.width>0&&rect.height>0,
            scrollable:!!rail&&rail.scrollWidth>rail.clientWidth+1};
        });
        if(cue.position!=='static'||!cue.content?.includes('SWIPE')||cue.display!=='block'||
           cue.pointerEvents!=='none'||!cue.visible||!cue.scrollable) {
          failures.push({width,page:'/admin.html',issue:'admin-swipe-cue-not-visible',detail:JSON.stringify(cue)});
        }
      }
      const bounds=await button.evaluate(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}});
      if(bounds.left < -2 || bounds.right > width+2) failures.push({width,page:'/admin.html',issue:'admin-tab-offscreen',detail:tab+' '+JSON.stringify(bounds)});
    }
    await page.screenshot({path:join(root,'artifacts','responsive',`admin-${browserName}-${width}.png`),fullPage:true,animations:'disabled'});
    totals.adminViewportRuns++;
  } catch(error) { failures.push({width,page:'/admin.html',issue:'admin-interaction',detail:error.message}); }
  await context.close();
}
await browser.close();
console.log(JSON.stringify({totals,pages,viewports,failures,samples},null,2));
if(failures.length) process.exit(1);

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const root=process.cwd(),files=[];
function walk(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){if(item.name.startsWith('.git')||item.name==='node_modules')continue;const full=path.join(dir,item.name);if(item.isDirectory())walk(full);else if(item.isFile()&&item.name.endsWith('.html'))files.push(full)}}
walk(root);
const publicPages=files.filter(f=>f===path.join(root,'index.html')||f.includes(path.sep+'tours'+path.sep)||f.includes(path.sep+'guides'+path.sep)||['booking-policy','cancellation-refund-policy','privacy-policy'].some(dir=>f.includes(path.sep+dir+path.sep)));
const failures=[],warnings=[];
const read=f=>fs.readFileSync(f,'utf8');
for(const file of publicPages){
 const html=read(file),rel=path.relative(root,file);
 const title=(html.match(/<title>([\s\S]*?)<\/title>/i)||[])[1]||'';
 const desc=(html.match(/<meta\s+name=["']description["']\s+content=["']([^"']*)["']/i)||[])[1]||'';
 const canonical=(html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']*)["']/i)||[])[1]||'';
 const h1=(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)||[])[1]||'';
 if(!title)failures.push(rel+': missing title');
 if(!desc)failures.push(rel+': missing meta description');
 if(desc.length>320)warnings.push(rel+': description is '+desc.length+' characters');
 if(!canonical)failures.push(rel+': missing canonical');
 if(!h1)failures.push(rel+': missing H1');
 if(!/application\/ld\+json/i.test(html))failures.push(rel+': missing structured data');
 const stripped=html.replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<style\b[\s\S]*?<\/style>/gi,'');
 for(const tag of stripped.matchAll(/<img\b[^>]*>/gi)){if(!/\balt\s*=/i.test(tag[0]))failures.push(rel+': image missing alt text')}
 for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  const attrs=match[1],code=match[2];
  if(/application\/ld\+json/i.test(attrs)||!code.trim())continue;
  try{new vm.Script(code,{filename:rel+' inline script'})}catch(e){failures.push(rel+': inline JavaScript syntax: '+e.stack||e.message)}
 }
 for(const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
  try{JSON.parse(match[1])}catch(e){failures.push(rel+': invalid JSON-LD: '+e.message)}
 }
}
const jsFiles=['assets/remy-live-tour-sync.js','assets/remy-currency.js','assets/remy-public-settings.js','assets/remy-i18n.js','tour-content.js'];
for(const rel of jsFiles){if(!fs.existsSync(path.join(root,rel))){failures.push(rel+': missing');continue}try{new vm.Script(read(path.join(root,rel)),{filename:rel})}catch(e){failures.push(rel+': JavaScript syntax: '+e.message)}}
const apiSource=read(path.join(root,'functions/api/[[path]].js'));
const cmsContentSource=read(path.join(root,'functions/_shared/cms-content-routes.js'));
const siteSettingsSource=read(path.join(root,'functions/_shared/site-settings-routes.js'));
const authSource=read(path.join(root,'functions/_shared/admin-auth.js'));
const mediaValidationSource=read(path.join(root,'functions/_shared/media-validation.js'));
const authGate=apiSource.indexOf('if (!env.SESSION_SECRET || !(await validSession(request, env.SESSION_SECRET)))');
const mediaUpload=apiSource.indexOf('if (path === "media/upload" && method === "POST")');
const bookingRoutes=read(path.join(root,'functions/_shared/booking-routes.js'));
const bookingPost=bookingRoutes.indexOf('export async function createBooking');
if(authGate<0||mediaUpload<authGate)failures.push('media upload must remain behind admin session authentication');
if(!apiSource.includes('Cross-origin request rejected.')||!apiSource.includes('new URL(origin).origin !== new URL(request.url).origin'))failures.push('state-changing API requests must reject cross-origin browser origins');
if(!authSource.includes('try { return decodeURIComponent(part.slice(name.length + 1)); } catch { return ""; }'))failures.push('malformed session cookies must fail closed without crashing API requests');
if(bookingPost<0||!bookingRoutes.slice(bookingPost,bookingPost+1200).includes('allowRequest(env.DB, request, "booking", 8)'))failures.push('public booking endpoint must retain rate limiting');
if(mediaUpload<0||!apiSource.includes('prepareBoundedMediaUploadStream(request.body,type,maxBytes,minBytes)')||!mediaValidationSource.includes('export async function prepareBoundedMediaUploadStream'))failures.push('media upload must validate actual file signatures through the shared validator');
if(!apiSource.includes('path === "pages/manage" && method === "PUT"'))failures.push('authenticated page CMS update endpoint missing');
if(!['getPublishedPage','listManagedPages','saveManagedPage'].every(name=>cmsContentSource.includes('export async function '+name)))failures.push('CMS page handlers must remain in the shared content routes module');
if(!['getPublicSiteSettings','getManagedSiteSettings','saveManagedSiteSettings'].every(name=>siteSettingsSource.includes('export async function '+name)))failures.push('Public and admin site settings handlers must remain in the shared site settings module');
if(!apiSource.includes('return getPublishedPage({ request, env, json, prepareCmsStorage, validPageKey })')||!apiSource.includes('return listManagedPages({ env, json, prepareCmsStorage, ensureTourTranslationMeta })')||!apiSource.includes('return saveManagedPage({ request, env, json, body, prepareCmsStorage, validPageKey })'))failures.push('CMS page route dispatcher must call the shared content handlers');
if(!apiSource.includes('return getPublicSiteSettings({ env, json, prepareCmsStorage })')||!apiSource.includes('return getManagedSiteSettings({ env, json, prepareCmsStorage })')||!apiSource.includes('return saveManagedSiteSettings({ request, env, json, body, prepareCmsStorage })'))failures.push('Site settings dispatcher must call the shared settings handlers');
for(const file of publicPages){
 const html=read(file).replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<style\b[\s\S]*?<\/style>/gi,'');
 for(const match of html.matchAll(/\bhref=["']([^"']+)["']/gi)){
  const href=match[1];if(!href||href.startsWith('#')||/^(mailto:|tel:|javascript:|data:)/i.test(href))continue;
  let pathname='';
  try{const u=new URL(href,'https://remytravels.com/');if(u.hostname!=='remytravels.com')continue;pathname=decodeURIComponent(u.pathname)}catch{continue}
  if(pathname.startsWith('/api/'))continue;
  let target=path.join(root,pathname.replace(/^\/+/,''));
  if(pathname.endsWith('/'))target=path.join(target,'index.html');
  else if(!path.extname(target)&&!fs.existsSync(target)){if(fs.existsSync(path.join(target,'index.html')))target=path.join(target,'index.html');else target+='.html'}
  if(!target.startsWith(root)||!fs.existsSync(target))failures.push(path.relative(root,file)+': broken internal link '+href);
 }
}
const sectionReconciliation=apiSource.slice(apiSource.indexOf('const sectionCases = {'),apiSource.indexOf('async function ensureMediaAssets'));
if(!sectionReconciliation.includes('section != ?')||!sectionReconciliation.includes('.bind(section, ...slugs, section).run()'))failures.push('Known tour slugs must be reconciled to their canonical public sections even when a stale non-empty section exists');
const safariSlugs=['white','weshwash','sinai','threepools','quad','buggy','bluecanyon','wadinakb','serabit','mountcatherine','horse'];
if(!safariSlugs.every(slug=>sectionReconciliation.includes('"'+slug+'"')))failures.push('Safari section reconciliation must cover all 11 canonical safari tour slugs');

const adminSource=read(path.join(root,'admin.html'));
const homeSource=read(path.join(root,'index.html'));
if(!apiSource.includes('CREATE TABLE IF NOT EXISTS media_assets')||!apiSource.includes('path.startsWith("media/d1/")')||!apiSource.includes('provider:"cloudflare-d1"'))failures.push('First-party D1 photo storage and public media delivery must be available');
if(!adminSource.includes('async function optimizeTourImage')||!adminSource.includes('async function uploadTourImage'))failures.push('Admin photo uploads must optimize images and use the first-party media API');
if(adminSource.includes('upload.imagekit.io')||adminSource.includes('uploadToImageKit'))failures.push('Admin photo uploads must not depend on the rejected ImageKit provider');
if(!adminSource.includes('id="homeVideoFile" type="file" accept="video/mp4,video/webm"')||!adminSource.includes('name="homeVideoUrl"'))failures.push('Admin featured video management must upload video files to the first-party media library');
if(!adminSource.includes('name="homeVideoEnabled"'))failures.push('Admin featured video controls must retain the visibility toggle');
const mediaUploadRoute=apiSource.slice(mediaUpload,apiSource.indexOf('if (path === "tours/import"',mediaUpload));
if(!mediaUploadRoute.includes('"video/mp4"')||!mediaUploadRoute.includes('mediaBucket.put(key,r2Body')||!mediaUploadRoute.includes('FixedLengthStream')||!mediaUploadRoute.includes('prepareBoundedMediaUploadStream')||!mediaUploadRoute.includes('The file contents do not match the selected media type')||!apiSource.includes('env.FEATURED_MEDIA || env.MEDIA'))failures.push('Media uploads must validate file signatures, enforce streamed byte limits and store objects in the configured R2 binding');
if(!apiSource.includes('Accept-Ranges')||!apiSource.includes('Content-Range'))failures.push('Hosted video delivery must support byte-range requests for seeking and progressive playback');
if(!homeSource.includes("document.createElement('video')")||!homeSource.includes('video.controls=true')||!homeSource.includes('s.homeVideoUrl'))failures.push('Homepage featured video must use a native HTML5 video player with controls');
if(!adminSource.includes('id="libraryUpload" type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif"'))failures.push('Media Library must expose photo uploads only');
const i18nSource=read(path.join(root,'assets/remy-i18n.js'));
if(!adminSource.includes("api('tours/manage')")||!adminSource.includes("o.value='tour-'+tour.slug"))failures.push('REMY Studio CMS must populate every tour from the live catalogue');
if(!['cmsPage','cmsLanguage','cmsStatus','cmsTitle','cmsDescription','cmsIntro','cmsBody'].every(id=>adminSource.includes('id="'+id+'"')))failures.push('REMY Studio CMS page and translation editor is incomplete');
if(!adminSource.includes("api('pages/manage',{method:'PUT'"))failures.push('REMY Studio CMS save action missing');
if(!i18nSource.includes("tourMatch?'tour-'")||!i18nSource.includes("lang='+encodeURIComponent(lang)")||!i18nSource.includes("document.documentElement.dir=lang==='ar'?'rtl':'ltr'"))failures.push('Public page language rendering must cover tour pages and Arabic RTL');
if(!i18nSource.includes("apply(initial)"))failures.push('Public site must load the configured default language and published English CMS content');
const localeHomepage=read(path.join(root,'index.html'));
const requiredLocales=['en'];
if(!i18nSource.includes("const supported=['en']"))failures.push('Public website must be restricted to English until localization is complete');
if(!localeHomepage.includes('.language-switcher{display:none!important}'))failures.push('Non-English public language picker must remain hidden during the English-only release');
for(const locale of requiredLocales){
 if(!apiSource.includes('"'+locale+'"'))failures.push('API language allowlist missing '+locale);
 if(!i18nSource.includes("'"+locale+"'"))failures.push('Public language switcher missing '+locale);
 if(!localeHomepage.includes('data-language="'+locale+'"'))failures.push('Homepage language menu missing '+locale);
 if(!adminSource.includes('value="'+locale+'"'))failures.push('Admin translation editor missing '+locale);
}
if(!adminSource.includes("language:'en'")||!adminSource.includes('id="cmsLanguage" type="hidden" value="en"'))failures.push('Admin CMS must read and save English content only');
if(!adminSource.includes('name="defaultLanguage" value="en"'))failures.push('Admin site settings must lock the website language to English');
if(!adminSource.includes("form.elements.namedItem('defaultLanguage').value='en'"))failures.push('Admin settings loader must not restore a legacy non-English default.');
if(!adminSource.includes('data-page="ai"')||!adminSource.includes('id="aiTranslationDisabled"')||!adminSource.includes('async function loadAiStatus()')||adminSource.includes("translations/tour"))failures.push('Admin AI Studio must remain English-only and must not expose multilingual draft generation');


const currencySource=read(path.join(root,'assets/remy-currency.js'));
if(!apiSource.includes('path === "exchange-rate"')||!apiSource.includes('loadEurEgpRate'))failures.push('Public EUR/EGP exchange-rate endpoint is missing');
if(!currencySource.includes("fetch('/api/exchange-rate'")||!currencySource.includes('remy-egp-equivalent'))failures.push('Public EUR prices must display their EGP equivalent from the exchange-rate endpoint');
if(!adminSource.includes('Price per person (EUR)')||!adminSource.includes('Currency is always EUR (€)')||!apiSource.includes('currency!=="EUR"'))failures.push('Tour and private prices must be restricted to EUR');
if(!read(path.join(root,'index.html')).includes('remy-currency.js'))failures.push('Homepage is missing the currency display script');


const tourCatalog=JSON.parse(read(path.join(root,'tour-catalog.json')));
for(const tour of tourCatalog){if(!tour.price||!/€/.test(tour.price)||/[$]|\b(?:USD|EGP)\b/i.test(tour.price))failures.push('Tour catalogue price must be EUR-only: '+tour.slug+' ('+tour.price+')')}
for(const file of publicPages.filter(f=>f.includes(path.sep+'tours'+path.sep))){const html=read(file);if(/[$][0-9]|%24[0-9]|\bUSD\b/i.test(html))failures.push(path.relative(root,file)+': legacy USD price or booking text remains')}


/* Editorial completeness audit for every individual tour page.
   This reports missing source content; it never invents or publishes tour facts. */
const editorialCoverage = [];
for (const file of publicPages.filter(f=>f.includes(path.sep+'tours'+path.sep))) {
 const html=read(file), rel=path.relative(root,file);
 const textOnly=html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').toLowerCase();
 const has=(...terms)=>terms.some(term=>textOnly.includes(term));
 const sections={
  highlights:has('highlights'),
  included:has('what is included','what’s included','what is included in'),
  excluded:has('not included','what is not included','excluded'),
  faq:has('frequently asked questions','faq'),
  preparation:has('what to bring','what should i bring','before you go'),
  itinerary:has('itinerary','programme','program','how the day unfolds','planning your'),
  timing:textOnly.includes(':00')||textOnly.includes(':30')||has('half day','full day','hours')
 };
 const missing=Object.entries(sections).filter(([,ok])=>!ok).map(([key])=>key);
 editorialCoverage.push({page:rel,missing});
 if(missing.some(x=>['highlights','included','excluded'].includes(x)))warnings.push(rel+': tour editorial content missing '+missing.filter(x=>['highlights','included','excluded'].includes(x)).join(', '));
}
const editorialSummary={
 tourPagesAudited:editorialCoverage.length,
 pagesWithHighlights:editorialCoverage.filter(x=>!x.missing.includes('highlights')).length,
 pagesWithInclusions:editorialCoverage.filter(x=>!x.missing.includes('included')).length,
 pagesWithExclusions:editorialCoverage.filter(x=>!x.missing.includes('excluded')).length,
 pagesWithFAQs:editorialCoverage.filter(x=>!x.missing.includes('faq')).length,
 pagesWithPreparationNotes:editorialCoverage.filter(x=>!x.missing.includes('preparation')).length,
 pagesWithItineraryOrPlanning:editorialCoverage.filter(x=>!x.missing.includes('itinerary')).length,
 pagesWithTiming:editorialCoverage.filter(x=>!x.missing.includes('timing')).length,
 incompletePages:editorialCoverage.filter(x=>x.missing.length).map(x=>({page:x.page,missing:x.missing}))
};
console.log('Tour editorial coverage: '+JSON.stringify(editorialSummary));

const homepage=read(path.join(root,'index.html'));
const heroImageTag=(homepage.match(/<div\\s+class=["']hero-visual["'][^>]*>[\\s\\S]*?<img\\b[^>]*>/i)||[])[0]||'';
const heroImageSrc=(heroImageTag.match(/\\bsrc=["']([^"']+)["']/i)||[])[1]||'';
const heroImagePreload=(homepage.match(/<link\\b(?=[^>]*\\brel=["']preload["'])(?=[^>]*\\bas=["']image["'])[^>]*>/i)||[])[0]||'';
const preloadedHeroSrc=(heroImagePreload.match(/\\bhref=["']([^"']+)["']/i)||[])[1]||'';
if(!heroImageSrc)failures.push('Homepage hero image must remain present in the initial HTML');
if(!heroImagePreload||preloadedHeroSrc!==heroImageSrc)failures.push('Homepage hero image preload must exactly match the rendered hero image URL');
if(!/\\bfetchpriority=["']high["']/i.test(heroImageTag)||!/\\bfetchpriority=["']high["']/i.test(heroImagePreload))failures.push('Homepage LCP hero image and its preload must both retain high fetch priority');
if(!homepage.includes('id="cards"')||homepage.includes('id="private-tours"')||homepage.includes('id="privateCards"'))failures.push('Homepage must use one shared live tour catalogue without a duplicate private catalogue');
if(!homepage.includes('id="bookingModeChoice"')||!homepage.includes('name="bookingMode"')||!homepage.includes('id="privateBookingBanner"'))failures.push('The shared tour catalogue must retain the group/private booking selector and tailored quote panel');
if(!homepage.includes('PRIVATE TOUR — ')||!homepage.includes('GROUP TOUR — published per-person group price applies'))failures.push('Booking records must distinguish group and private requests without changing published group rates');
if(!homepage.includes("const renderRegionGroups=(target)=>")||!homepage.includes("renderRegionGroups(document.getElementById('cards'))"))failures.push('The single public tour catalogue must retain the live, geographically grouped trip list');
if(!apiSource.includes('private_pricing')||!apiSource.includes('cleanPrivatePricing')||!apiSource.includes('ALTER TABLE tours ADD COLUMN private_pricing'))failures.push('Private tour group-size pricing must be stored and validated in D1');
if(!homepage.includes('function updatePrivateQuote()')||!homepage.includes('privatePriceQuote')||!homepage.includes('/api/private-tour-quote?slug='))failures.push('Private quote estimate must be fetched for the selected tour and party size without embedding pricing tiers in the public catalogue');
const publicToursRoute=apiSource.indexOf('if (path === "tours" && method === "GET")');
const privateQuoteRoute=apiSource.indexOf('if (path === "private-tour-quote" && method === "GET")');
const manageToursRoute=apiSource.indexOf('if (path === "tours/manage" && method === "GET")');
if(publicToursRoute<0||apiSource.slice(publicToursRoute,apiSource.indexOf('if (path === "private-tour-quote"',publicToursRoute)).includes('private_pricing'))failures.push('Public tour catalogue must not select or return private pricing tiers');
if(privateQuoteRoute<0||!apiSource.slice(privateQuoteRoute,apiSource.indexOf('// First-party D1 media fallback',privateQuoteRoute)).includes('allowRequest(env.DB, request, "private-tour-quote", 12)')||!apiSource.slice(privateQuoteRoute,apiSource.indexOf('// First-party D1 media fallback',privateQuoteRoute)).includes('Cache-Control": "no-store"'))failures.push('Private quote endpoint must be rate-limited and non-cacheable');
if(manageToursRoute<authGate||!apiSource.slice(manageToursRoute,manageToursRoute+500).includes('private_pricing'))failures.push('Private pricing tiers must remain available only through the authenticated tour-management route');
if(!adminSource.includes('tourPrivatePricing')||!adminSource.includes('parsePrivatePricingInput')||!adminSource.includes('private_pricing:privatePricing'))failures.push('Admin must support editing private group-size pricing tiers');
if(!homepage.includes('name="nationality"')||!homepage.includes('bookingConfirmationCode')||homepage.includes('window.location.href=waUrl'))failures.push('Tour bookings must collect nationality and finish with an on-site reference confirmation, without a WhatsApp redirect');
if(!apiSource.includes('ensureBookingNationalityColumn')||!apiSource.includes('ALTER TABLE bookings ADD COLUMN nationality'))failures.push('Existing D1 bookings must be upgraded safely to store guest nationality');
if(!adminSource.includes('esc(b.nationality||'))failures.push('Booking management must display guest nationality');
const trackingPage=read(path.join(root,'booking-tracking.html'));
if(!apiSource.includes('path === "booking-track" && method === "GET"')||!apiSource.includes('SELECT booking_code, service_name, travel_date, guests, status, created_at, updated_at FROM bookings'))failures.push('Public booking tracking API must return only reference, trip details and status');
if(!apiSource.includes('allowRequest(env.DB, request, "booking-track", 5)')||!bookingRoutes.includes('crypto.randomUUID().replace(/-/g, "").toUpperCase()'))failures.push('Booking tracking must be rate-limited and new references must use high-entropy random IDs');
if(!trackingPage.includes('/api/booking-track?reference=')||!trackingPage.includes('id="statusPill"')||!trackingPage.includes('id="updatedAt"'))failures.push('Customer tracking page must look up a reference and show status and last update');
if(!homepage.includes('booking-tracking.html?reference=')||!homepage.includes('Track your booking'))failures.push('Booking confirmation and website navigation must link to customer tracking');
const trackingScriptStart=trackingPage.indexOf('<script>')+8;
const trackingScriptEnd=trackingPage.indexOf('</script>',trackingScriptStart);
try{if(trackingScriptStart<8||trackingScriptEnd<trackingScriptStart)throw new Error('missing tracking script');new vm.Script(trackingPage.slice(trackingScriptStart,trackingScriptEnd),{filename:'booking-tracking.html inline script'})}catch(e){failures.push('Booking tracking page JavaScript: '+e.message)}


if(!i18nSource.includes('full tour description is not yet available'))failures.push('Tour translation must clearly disclose when the full body is missing');
if(!i18nSource.includes('homepage translation is incomplete'))failures.push('Homepage translation must disclose when its localized body is missing');
const publicPagesRoute=apiSource.indexOf('if (path === "pages" && method === "GET")');
const pagesManageRoute=apiSource.indexOf('if (path === "pages/manage" && method === "GET")');
if(publicPagesRoute<0||!cmsContentSource.includes("status='published'")||!apiSource.includes("return getPublishedPage({ request, env, json, prepareCmsStorage, validPageKey })"))failures.push('Public page API must expose published content only');
if(pagesManageRoute<authGate)failures.push('Page CMS management endpoints must remain behind admin authentication');



const sitemap=read(path.join(root,'sitemap.xml'));
const urls=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
const categoryPages=publicPages.filter(f=>f.includes(path.sep+'tours'+path.sep)&&/name=["']remy-page-type["']\s+content=["']category["']/i.test(read(f)));
const tours=publicPages.filter(f=>f.includes(path.sep+'tours'+path.sep)&&path.basename(path.dirname(f))!=='tours'&&!categoryPages.includes(f));
const guides=publicPages.filter(f=>f.includes(path.sep+'guides'+path.sep));
const localeList=['en'];
if(tours.length!==52)failures.push('Expected exactly 52 tour landing pages; found '+tours.length);
if(guides.length!==4)failures.push('Expected the guide hub plus three guide articles; found '+guides.length);
if(!cmsContentSource.includes('if (status === "published" && !pageBody)'))failures.push('CMS must reject publishing a translation without its full body');
if(!apiSource.includes('path === "pages/coverage" && method === "GET"'))failures.push('Public translation coverage endpoint is missing');
if(!apiSource.includes('expected_cell_count: pages.length')||!apiSource.includes('coverage_status')||!apiSource.includes('translation_mode'))failures.push('Translation coverage must return the complete page × locale matrix with explicit source and translation states');
if(!apiSource.includes('expected_page_count: pageKeys.length')||!apiSource.includes('"tour-white"'))failures.push('Translation coverage must include all 52 tour pages, four guides and homepage');
if(!apiSource.includes('cms_record_count: (rows.results || []).length'))failures.push('Translation coverage must report the number of stored CMS records');
if(!localeList.every(locale=>apiSource.includes('"'+locale+'"')))failures.push('API must retain English as the active language');
if(!apiSource.includes('const languages = ["en"];')||!cmsContentSource.includes('language !== "en"'))failures.push('Public coverage and CMS write APIs must be English-only');
for(const file of tours){const slug=path.basename(path.dirname(file)),url='https://remytravels.com/tours/'+slug+'/';if(!urls.includes(url))failures.push('sitemap missing '+url)}
if(categoryPages.length!==7)failures.push('Expected exactly 7 category landing pages; found '+categoryPages.length);
for(const file of categoryPages){const slug=path.basename(path.dirname(file)),url='https://remytravels.com/tours/'+slug+'/';if(!urls.includes(url))failures.push('sitemap missing category '+url)}
for(const file of guides){const rel=path.relative(root,file).replace(/\\/g,'/').replace(/index\.html$/,'');const url='https://remytravels.com/'+rel;if(!urls.includes(url))failures.push('sitemap missing '+url)}


const tourSyncSource=read(path.join(root,'assets/remy-live-tour-sync.js'));
const tourContentSource=read(path.join(root,'tour-content.js'));
if(!tourSyncSource.includes('function buildTourEditorialGuide(tour)')||!tourSyncSource.includes('await loadEditorialContent()'))failures.push('Tour pages must build the editorial guide from approved tour content');
if(!tourSyncSource.includes('remy-tour-editorial-faq-schema')||!tourSyncSource.includes('tour-editorial-faq-item'))failures.push('Tour editorial FAQ content and structured data are required');
const destinationGuideKeys=[...tourContentSource.matchAll(/^([a-z0-9]+):\{en:/gm)].map(m=>m[1]);
if(destinationGuideKeys.length!==52)failures.push('Expected destination guide copy for all 52 tours; found '+destinationGuideKeys.length);
for(const file of tours){const html=read(file);if(!html.includes('remy-live-tour-sync.js'))failures.push(path.relative(root,file)+': missing tour sync script for editorial guide');}
for(const file of tours){const html=read(file);const rel=path.relative(root,file);if(!html.includes('id="remy-tour-editorial-guide"')||!html.includes('data-prerendered="true"'))failures.push(rel+': editorial guide must be present in the original HTML source');if((html.match(/class="tour-editorial-faq-item"/g)||[]).length!==7)failures.push(rel+': expected seven server-rendered tour FAQs');for(const marker of ['DESTINATION GUIDE','PLACE-BY-PLACE GUIDE','PRICE TRANSPARENCY','BEFORE YOU BOOK'])if(!html.includes(marker))failures.push(rel+': missing prerendered editorial section '+marker);}

const guideBatchKeys=['guide-blue-hole-abu-galum','guide-mount-sinai-from-dahab','guide-sinai-canyon-safari'];
if(!apiSource.includes('page_content_seeded_v3'))failures.push('Versioned guide translation migration marker missing');
if(!apiSource.includes('Reviewed first content batch: complete Arabic and Russian guide articles'))failures.push('Reviewed Arabic/Russian guide translation batch missing');
for(const key of guideBatchKeys){
 for(const locale of ['ar','ru']){
  if(!apiSource.includes('["'+key+'","'+locale+'",'))failures.push('Guide translation missing: '+key+' / '+locale);
 }
}
if((apiSource.match(/\["guide-(?:blue-hole-abu-galum|mount-sinai-from-dahab|sinai-canyon-safari)","(?:ar|ru)",/g)||[]).length!==6)failures.push('Guide translation migration must contain exactly six reviewed page/language entries');
if(!apiSource.includes('ON CONFLICT(page_key,language) DO UPDATE SET title=excluded.title,description=excluded.description,intro=excluded.intro,body=excluded.body,status=\'published\''))failures.push('Guide translation migration must safely upsert complete published CMS records');
if(!urls.includes('https://remytravels.com/'))failures.push('sitemap missing homepage');
if(!sitemap.includes('<urlset')||!sitemap.includes('</urlset>'))failures.push('sitemap XML wrapper invalid');
console.log(JSON.stringify({publicPages:publicPages.length,tourPages:tours.length,guidePages:guides.length,sitemapUrls:urls.length,failures,warnings},null,2));
if(failures.length)process.exit(1);

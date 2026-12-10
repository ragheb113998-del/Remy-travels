(function(){
'use strict';
const map={
 '/':'home',
 '/guides/':'guides',
 '/guides/blue-hole-abu-galum/':'guide-blue-hole-abu-galum',
 '/guides/mount-sinai-from-dahab/':'guide-mount-sinai-from-dahab',
 '/guides/sinai-canyon-safari/':'guide-sinai-canyon-safari'
};
const path=location.pathname.endsWith('/')?location.pathname:location.pathname+'/';
const tourMatch=path.match(/^\/tours\/([a-z0-9-]+)\/$/);
const pageKey=map[path]||(tourMatch?'tour-'+tourMatch[1]:null);
if(!pageKey)return;
const basePage={
 title:document.title,
 description:document.querySelector('meta[name="description"]')?.content||'',
 ogTitle:document.querySelector('meta[property="og:title"]')?.content||'',
 ogDescription:document.querySelector('meta[property="og:description"]')?.content||'',
 h1:document.querySelector('.hero h1')?.textContent||'',
 lead:document.querySelector('.hero-lead,.dek,.hero p')?.textContent||'',
 guideContent:pageKey.startsWith('guide-')?document.querySelector('.content')?.cloneNode(true):null
};
const supported=['en','ar','ru','pl','fr','it','de','es','lt','zh-CN','ko','ja','nl','mt'];
const languageOptions=[['en','🇬🇧','English'],['ar','🇪🇬','العربية'],['ru','🇷🇺','Русский'],['pl','🇵🇱','Polski'],['fr','🇫🇷','Français'],['it','🇮🇹','Italiano'],['de','🇩🇪','Deutsch'],['es','🇪🇸','Español'],['lt','🇱🇹','Lietuvių'],['zh-CN','🇨🇳','中文'],['ko','🇰🇷','한국어'],['ja','🇯🇵','日本語'],['nl','🇳🇱','Nederlands'],['mt','🇲🇹','Malti']];
const mediaStyle=document.createElement('style');mediaStyle.id='remy-responsive-media';mediaStyle.textContent='img,video,iframe{max-width:100%}img{height:auto}';(document.head||document.documentElement).append(mediaStyle);
function language(){try{return localStorage.getItem('remy-language')||document.documentElement.lang||'en'}catch{return document.documentElement.lang||'en'}}
function hasSavedLanguage(){try{return Boolean(localStorage.getItem('remy-language'))}catch{return false}}
function switcher(){
 const existing=document.getElementById('lang');
 if(path==='/'&&existing){
  existing.addEventListener('change',()=>{const value=existing.value;if(supported.includes(value)){try{localStorage.setItem('remy-language',value)}catch{};apply(value)}});
  return;
 }
 const add=()=>{
  const host=document.body;
  if(!host){document.addEventListener('DOMContentLoaded',add,{once:true});return}
  if(document.querySelector('.remy-language-control'))return;
  const wrap=document.createElement('label');wrap.className='remy-language-control';
  wrap.style.cssText='position:fixed;top:12px;left:12px;right:auto;z-index:99999;display:flex;align-items:center;gap:7px;margin:0;padding:4px 6px;border:1px solid #b9955e;border-radius:6px;background:rgba(244,240,231,.96);color:#17231d;font:600 11px Arial,sans-serif;box-shadow:0 2px 12px rgba(0,0,0,.12)';
  const select=document.createElement('select');select.setAttribute('aria-label','Choose website language');
  select.style.cssText='border:1px solid #b9955e;border-radius:4px;padding:7px 9px;background:transparent;color:inherit;font:inherit;max-width:130px';
  languageOptions.forEach(([v,flag,name])=>{const o=document.createElement('option');o.value=v;o.textContent=flag+' '+name;select.append(o)});
  select.value=supported.includes(language())?language():'en';
  select.addEventListener('change',()=>{try{localStorage.setItem('remy-language',select.value)}catch{};apply(select.value)});
  wrap.append(select);host.append(wrap);
 };
 add();
}
function textParagraphs(value){
 const box=document.createElement('div');box.className='remy-localized-copy';
 box.style.cssText='max-width:760px;padding:12px 0 32px;line-height:1.85;white-space:normal';
 String(value||'').split(/\n+/).map(x=>x.trim()).filter(Boolean).forEach(line=>{const p=document.createElement('p');p.textContent=line;p.style.cssText='margin:0 0 16px;font-size:15px;line-height:1.85';box.append(p)});
 return box;
}
function showNotice(message){
 let n=document.querySelector('.remy-language-notice');
 if(!n){n=document.createElement('p');n.className='remy-language-notice';n.style.cssText='padding:8px 12px;margin:10px auto;max-width:900px;background:#eee8da;color:#655b49;font:12px/1.5 Arial,sans-serif';const nav=document.querySelector('.nav');if(nav)nav.after(n)}
 n.textContent=message;
}
function hideNotice(){document.querySelector('.remy-language-notice')?.remove()}
async function apply(lang){
 if(!supported.includes(lang))lang='en';
 switcher();
 const existing=path==='/'?document.getElementById('lang'):null;
 // The homepage has its own reviewed language dictionaries plus Google Translate fallback.
 // Delegate every homepage locale to that single controller to avoid competing DOM rewrites.
 if(existing){
  if(existing.value!==lang){existing.value=lang;existing.dispatchEvent(new Event('change',{bubbles:true}))}
  return;
 }
 const select=document.querySelector('.remy-language-control select');if(select)select.value=lang;
 try{
  const response=await fetch('/api/pages?slug='+encodeURIComponent(pageKey)+'&lang='+encodeURIComponent(lang),{cache:'no-store'});
  if(!response.ok)throw new Error('Translation unavailable');
  const data=await response.json(),page=data.page;
  if(!page){
   document.documentElement.lang='en';document.documentElement.dir='ltr';document.title=basePage.title;
   const meta=document.querySelector('meta[name="description"]');if(meta)meta.content=basePage.description;
   const ogTitle=document.querySelector('meta[property="og:title"]');if(ogTitle)ogTitle.content=basePage.ogTitle;
   const ogDescription=document.querySelector('meta[property="og:description"]');if(ogDescription)ogDescription.content=basePage.ogDescription;
   const h1=document.querySelector('.hero h1');if(h1)h1.textContent=basePage.h1;
   const lead=document.querySelector('.hero-lead,.dek,.hero p');if(lead)lead.textContent=basePage.lead;
   document.querySelector('.remy-localized-copy')?.remove();
   if(basePage.guideContent){const current=document.querySelector('.content');if(current)current.replaceWith(basePage.guideContent.cloneNode(true))}
   if(lang==='en')hideNotice();else showNotice('This page is currently available in English.');return
  }
  document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';
  const h1Text=String(page.title||'').replace(/\s*\|\s*REMY TRAVELS.*$/i,'');
  document.title=/REMY TRAVELS/i.test(page.title)?page.title:page.title+' | REMY TRAVELS';
  const meta=document.querySelector('meta[name="description"]');if(meta)meta.content=page.description;
  const ogTitle=document.querySelector('meta[property="og:title"]');if(ogTitle)ogTitle.content=document.title;
  const ogDescription=document.querySelector('meta[property="og:description"]');if(ogDescription)ogDescription.content=page.description;
  const twitterTitle=document.querySelector('meta[name="twitter:title"]');if(twitterTitle)twitterTitle.content=document.title;
  const twitterDescription=document.querySelector('meta[name="twitter:description"]');if(twitterDescription)twitterDescription.content=page.description;
  const h1=document.querySelector('.hero h1');if(h1)h1.textContent=h1Text;
  const lead=document.querySelector('.hero-lead,.dek,.hero p');if(lead)lead.textContent=page.intro;
  if(page.body&&pageKey.startsWith('guide-')){
   const content=document.querySelector('.content');
   if(content){const cta=content.querySelector('.cta')?.cloneNode(true),related=content.querySelector('.related')?.cloneNode(true);content.replaceChildren(textParagraphs(page.body));if(cta)content.append(cta);if(related)content.append(related)}
   hideNotice();
  }else if(page.body&&pageKey.startsWith('tour-')){
   const hero=document.querySelector('.hero');if(hero){document.querySelector('.remy-localized-copy')?.remove();hero.insertAdjacentElement('afterend',textParagraphs(page.body))}
   hideNotice();
  }else if(pageKey.startsWith('tour-')){
   document.querySelector('.remy-localized-copy')?.remove();
   showNotice('The page title and introduction are translated, but the full tour description is not yet available in this language. Some details remain in English.');
  }else if(pageKey==='home'){
   const hero=document.querySelector('.hero');if(hero&&page.body){document.querySelector('.remy-localized-copy')?.remove();hero.insertAdjacentElement('afterend',textParagraphs(page.body));hideNotice()}
   else showNotice('The homepage translation is incomplete. Some content remains in English.');
  }else if(page.body&&pageKey==='guides'){
   const content=document.querySelector('.content');if(content){document.querySelector('.remy-localized-copy')?.remove();content.insertBefore(textParagraphs(page.body),content.firstChild)}
   showNotice('Guide links and detailed articles may still contain English text.');
  }else if(pageKey.startsWith('guide-'))showNotice('The introduction is translated. Detailed guide content is still being translated.');
  else hideNotice();
 }catch(e){console.warn('REMY translation could not be loaded',e);showNotice('English content is shown while this translation loads.')}
}
switcher();
window.addEventListener('load',switcher,{once:true});
if(hasSavedLanguage()){const current=language();if(current!=='en')apply(current)}
else{fetch('/api/site-settings/public',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{const preferred=data?.settings?.defaultLanguage;const initial=preferred&&supported.includes(preferred)?preferred:'en';if(initial!=='en'){try{localStorage.setItem('remy-language',initial)}catch{}}apply(initial)}).catch(()=>apply('en'))}
})();
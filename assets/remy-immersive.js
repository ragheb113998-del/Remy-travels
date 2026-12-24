/* REMY immersive experience — Spline, Unicorn Studio, Rive and dotLottie. */
(function(){
 'use strict';
 if(window.__REMY_IMMERSIVE__)return;window.__REMY_IMMERSIVE__=true;
 var reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 var mobile=window.matchMedia&&window.matchMedia('(max-width:760px)').matches;
 var loaded={spline:false,unicorn:false,rive:false,lottie:false};
 function mountNativeSinaiScene(){
  var visual=document.querySelector('.hero-reimagined .hero-visual');
  if(!visual||visual.querySelector('.remy-sinai-art'))return;
  var ns='http://www.w3.org/2000/svg';
  var svg=document.createElementNS(ns,'svg');
  svg.setAttribute('class','remy-sinai-art');
  svg.setAttribute('viewBox','0 0 1440 760');
  svg.setAttribute('preserveAspectRatio','xMidYMid slice');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  svg.innerHTML='<defs><radialGradient id="remySunGlow"><stop offset="0" stop-color="#f8e4b8" stop-opacity=".9"/><stop offset=".34" stop-color="#e7c58c" stop-opacity=".34"/><stop offset="1" stop-color="#e7c58c" stop-opacity="0"/></radialGradient><linearGradient id="remyRidgeGold" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f2d7a6" stop-opacity=".74"/><stop offset="1" stop-color="#b99a62" stop-opacity=".12"/></linearGradient><linearGradient id="remySeaLine"><stop stop-color="#b4d8ca" stop-opacity="0"/><stop offset=".5" stop-color="#b4d8ca" stop-opacity=".72"/><stop offset="1" stop-color="#b4d8ca" stop-opacity="0"/></linearGradient></defs><g class="remy-sun"><circle cx="1100" cy="245" r="170" fill="url(#remySunGlow)"/><circle cx="1100" cy="245" r="54" fill="none" stroke="#f0d7a9" stroke-opacity=".58" stroke-width="1"/><circle cx="1100" cy="245" r="72" fill="none" stroke="#f0d7a9" stroke-opacity=".2" stroke-width="1" stroke-dasharray="2 8"/></g><g class="remy-ridge" fill="none" stroke="url(#remyRidgeGold)" stroke-linecap="round" stroke-linejoin="round"><path d="M520 620 670 470 735 520 860 330 930 405 1035 285 1110 365 1215 250 1320 390 1450 310" stroke-width="2.2"/><path d="M610 650 760 545 835 570 970 420 1040 470 1160 365 1230 430 1360 350 1460 420" stroke-width="1.2" opacity=".62"/><path d="M810 650 920 560 1000 585 1115 475 1190 520 1300 455 1430 520" stroke-width="1" opacity=".42"/></g><g class="remy-water" fill="none" stroke="url(#remySeaLine)" stroke-width="1.3"><path d="M760 635c120-18 220 18 340 0s220-18 340 0"/><path d="M700 662c145-16 250 16 390 0s250-16 390 0" opacity=".72"/><path d="M830 690c115-12 210 12 325 0s210-12 325 0" opacity=".5"/><path d="M900 715c90-8 170 8 260 0s170-8 260 0" opacity=".35"/></g>';
  visual.appendChild(svg);
 }

 function safeUrl(value,hosts,extension){
  if(typeof value!=='string'||!value.trim())return '';
  try{var u=new URL(value.trim(),location.origin);if(u.protocol!=='https:'&&u.origin!==location.origin)return '';if(extension&&!extension.test(u.pathname))return '';if(hosts&&u.origin!==location.origin&&hosts.indexOf(u.hostname)===-1)return '';return u.href}catch(e){return ''}
 }
 function script(src,id,type){return new Promise(function(resolve,reject){var existing=document.getElementById(id);if(existing){if(existing.dataset.loaded==='true')return resolve();existing.addEventListener('load',resolve,{once:true});existing.addEventListener('error',reject,{once:true});return}var s=document.createElement('script');s.id=id;s.src=src;s.async=true;if(type==='module')s.type='module';s.onload=function(){s.dataset.loaded='true';resolve()};s.onerror=reject;document.head.appendChild(s)})}
 function observe(el,fn){if(!el)return;if(!('IntersectionObserver'in window)){fn();return}var io=new IntersectionObserver(function(entries){if(entries.some(function(e){return e.isIntersecting})){io.disconnect();fn()}},{rootMargin:'180px'});io.observe(el)}
 function makeLayer(hero,cls){var el=document.createElement('div');el.className='remy-immersive-layer '+cls;el.setAttribute('aria-hidden','true');hero.prepend(el);return el}
 function configure(settings){
  if(reduced||!settings)return;
  var hero=document.querySelector('.hero');if(!hero)return;
  var spline=safeUrl(settings.splineSceneUrl,['prod.spline.design'],/\.splinecode$/i);
  var unicorn=typeof settings.unicornProjectId==='string'&&/^[a-zA-Z0-9_-]{8,128}$/.test(settings.unicornProjectId.trim())?settings.unicornProjectId.trim():'';
  var rive=safeUrl(settings.riveAnimationUrl,null,/\.riv$/i);
  var lottie=safeUrl(settings.lottieAnimationUrl,null,/\.(json|lottie)$/i);
  if((spline||unicorn)&&!mobile){
   if(spline){
    var splineLayer=makeLayer(hero,'remy-spline-layer');
    observe(hero,function(){if(loaded.spline)return;loaded.spline=true;script('https://cdn.spline.design/@splinetool/viewer/build/spline-viewer.js','remy-spline-viewer-sdk','module').then(function(){var viewer=document.createElement('spline-viewer');viewer.setAttribute('url',spline);viewer.setAttribute('loading','lazy');viewer.setAttribute('events-target','global');viewer.style.cssText='width:100%;height:100%;display:block';splineLayer.appendChild(viewer);splineLayer.classList.add('is-ready')}).catch(function(){splineLayer.remove()})});
   }
   if(unicorn){
    var unicornLayer=makeLayer(hero,'remy-unicorn-layer');
    var scene=document.createElement('div');scene.className='remy-unicorn-scene';scene.setAttribute('data-us-project',unicorn);scene.setAttribute('data-us-lazyload','true');scene.setAttribute('data-us-production','true');scene.setAttribute('data-us-scale','0.7');scene.setAttribute('data-us-dpi','1');scene.setAttribute('data-us-fps','30');scene.setAttribute('data-us-disablemobile','true');scene.setAttribute('data-us-arialabel','Decorative Sinai-inspired light and texture');unicornLayer.appendChild(scene);
    observe(hero,function(){if(loaded.unicorn)return;loaded.unicorn=true;script('https://cdn.jsdelivr.net/gh/hiunicornstudio/unicornstudio.js@v2.6.6/dist/unicornStudio.umd.js','remy-unicorn-sdk').then(function(){return window.UnicornStudio&&window.UnicornStudio.init?window.UnicornStudio.init():null}).then(function(){unicornLayer.classList.add('is-ready')}).catch(function(){unicornLayer.remove()})});
   }
  }
  if(rive||lottie){
   var accent=document.createElement('div');accent.className='remy-immersive-accent';accent.setAttribute('aria-hidden','true');hero.appendChild(accent);
   if(rive){
    var canvas=document.createElement('canvas');canvas.width=220;canvas.height=220;canvas.setAttribute('aria-hidden','true');accent.appendChild(canvas);
    observe(accent,function(){if(loaded.rive)return;loaded.rive=true;script('https://unpkg.com/@rive-app/webgl2@2.40.1','remy-rive-sdk').then(function(){if(!window.rive||!window.rive.Rive)throw Error('Rive runtime unavailable');var instance=new window.rive.Rive({src:rive,canvas:canvas,autoplay:true,autoBind:true,onLoad:function(){instance.resizeDrawingSurfaceToCanvas()}});window.addEventListener('resize',function(){instance.resizeDrawingSurfaceToCanvas()},{passive:true})}).catch(function(){canvas.remove()})});
   }
   if(lottie){
    observe(accent,function(){if(loaded.lottie)return;loaded.lottie=true;script('https://unpkg.com/@lottiefiles/dotlottie-wc@0.8.1/dist/dotlottie-wc.js','remy-dotlottie-sdk','module').then(function(){var player=document.createElement('dotlottie-wc');player.setAttribute('src',lottie);player.setAttribute('autoplay','');player.setAttribute('loop','');player.setAttribute('mode','forward');accent.appendChild(player)}).catch(function(){})});
   }
  }
 }
 (window.REMY_PUBLIC_SETTINGS_PROMISE||fetch('/api/site-settings/public',{cache:'no-store'}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})).then(function(data){var settings=data&&data.settings?data.settings:{};if(settings.nativeSinaiSceneEnabled!==false)mountNativeSinaiScene();if(data&&data.settings)configure(settings)}).catch(function(){mountNativeSinaiScene()});
 window.REMYImmersive={configure:configure};
})();
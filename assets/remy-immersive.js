/* REMY immersive experience — Spline, Unicorn Studio, Rive and dotLottie. */
(function(){
 'use strict';
 if(window.__REMY_IMMERSIVE__)return;window.__REMY_IMMERSIVE__=true;
 var reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 var mobile=window.matchMedia&&window.matchMedia('(max-width:760px)').matches;
 var loaded={spline:false,unicorn:false,rive:false,lottie:false};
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
 fetch('/api/site-settings/public',{cache:'no-store'}).then(function(r){return r.ok?r.json():null}).then(function(data){if(data&&data.settings)configure(data.settings)}).catch(function(){});
 window.REMYImmersive={configure:configure};
})();
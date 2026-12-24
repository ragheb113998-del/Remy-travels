/* REMY cinematic motion — progressive enhancement and accessibility first. */
(function(){
  'use strict';
  if(window.__remyCinematicMotion)return;window.__remyCinematicMotion=true;
  var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var progress=document.createElement('div');progress.id='remy-motion-progress';progress.setAttribute('aria-hidden','true');progress.innerHTML='<span></span>';document.body.appendChild(progress);
  var bar=progress.firstElementChild,raf=0,viewportWidth=window.innerWidth,hero=document.querySelector('.hero-reimagined .hero-visual img');
  function updateScroll(){
    raf=0;var doc=document.documentElement,max=doc.scrollHeight-window.innerHeight;
    bar.style.transform='scaleX('+(max>0?Math.min(1,Math.max(0,window.scrollY/max)):0)+')';
    if(!reduce&&viewportWidth>760&&hero){var y=Math.min(32,Math.max(-8,window.scrollY*.045));hero.style.setProperty('--remy-motion-offset',y+'px');hero.style.translate='0 '+y+'px'}
  }
  function schedule(){if(!raf)raf=requestAnimationFrame(updateScroll)}
  window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',function(){viewportWidth=window.innerWidth;schedule()},{passive:true});updateScroll();
  if(reduce)return;
  var selectors=['.sectionhead','.introcopy','.introimg','.destination-card','.card','.featured-experiences .experience-card','.trip-mode-shortcut','.remy-guest-gallery','.remy-home-video','.directory .section-head','.intro-strip'];
  var nodes=[];selectors.forEach(function(s){document.querySelectorAll(s).forEach(function(n){if(nodes.indexOf(n)<0)nodes.push(n)})});
  if(!nodes.length)return;
  nodes.forEach(function(n,i){n.classList.add('remy-motion-reveal');if(n.matches('.destination-card,.card,.remy-guest-gallery'))n.style.setProperty('--remy-motion-delay',Math.min(i%4,3)*85+'ms');if(n.matches('.destination-card,.card')){var img=n.querySelector('img');if(img&&img.parentElement)img.parentElement.classList.add('remy-motion-image')}});
  if(!('IntersectionObserver'in window)){nodes.forEach(function(n){n.classList.add('remy-motion-visible')});return}
  var observer=new IntersectionObserver(function(entries){entries.forEach(function(e){if(e.isIntersecting){e.target.classList.add('remy-motion-visible');observer.unobserve(e.target)}})},{rootMargin:'0px 0px -7% 0px',threshold:.08});
  nodes.forEach(function(n){observer.observe(n)});
})();

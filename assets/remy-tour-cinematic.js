/* REMY tour detail cinematic motion — progressive enhancement. */
(function(){
 'use strict';
 if(window.__REMY_TOUR_CINEMATIC__)return;window.__REMY_TOUR_CINEMATIC__=true;
 var reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 var selectors=['main .hero','.booking-options','.content > .panel','main > .panel','.editorial-field-notes','.tour-editorial-guide','.remy-gallery','.remy-tour-video'];
 function decorate(root){
  var nodes=[];
  selectors.forEach(function(selector){try{(root||document).querySelectorAll(selector).forEach(function(node){if(!node.classList.contains('remy-cinematic-reveal'))nodes.push(node)})}catch(e){}});
  nodes.forEach(function(node,index){
   node.classList.add('remy-cinematic-reveal');
   node.style.setProperty('--remy-reveal-delay',Math.min(index%4,3)*85+'ms');
   if(reduced){node.classList.add('is-visible');return}
   if(observer)observer.observe(node);else node.classList.add('is-visible');
  });
 }
 var observer=(!reduced&&'IntersectionObserver'in window)?new IntersectionObserver(function(entries){
  entries.forEach(function(entry){if(entry.isIntersecting){entry.target.classList.add('is-visible');observer.unobserve(entry.target)}});
 },{threshold:.12,rootMargin:'0px 0px -45px 0px'}):null;
 function init(){decorate(document);var main=document.querySelector('main');if(!main)return;
  if('MutationObserver'in window){var watcher=new MutationObserver(function(records){var added=[];records.forEach(function(record){record.addedNodes.forEach(function(node){if(node.nodeType===1)added.push(node)})});added.forEach(function(node){decorate(node);if(node.matches&&node.matches('.remy-tour-video,.remy-gallery'))decorate(document)})});watcher.observe(main,{childList:true,subtree:true})}
  var hero=main.querySelector('.hero .photo');if(hero&&!reduced){hero.addEventListener('load',function(){hero.classList.add('remy-cinematic-image-ready')},{once:true})}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
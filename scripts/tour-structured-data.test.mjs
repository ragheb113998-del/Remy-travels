import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const catalog=JSON.parse(fs.readFileSync('tour-catalog.json','utf8'));

test('every catalogue entry has a canonical TouristTrip page with complete core identity',()=>{
 assert.ok(Array.isArray(catalog)&&catalog.length>0,'tour catalogue must be populated');
 const seen=new Set();
 for(const tour of catalog){
  assert.ok(tour.slug&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tour.slug),'valid tour slug required');
  assert.ok(!seen.has(tour.slug),'duplicate catalogue slug: '+tour.slug);
  seen.add(tour.slug);
  const path='tours/'+tour.slug+'/index.html';
  assert.ok(fs.existsSync(path),'missing detail page: '+path);
  const html=fs.readFileSync(path,'utf8');
  const canonical='https://remytravels.com/tours/'+tour.slug+'/';
  assert.ok(html.includes('<link rel="canonical" href="'+canonical+'">'),'canonical mismatch: '+tour.slug);
  const marker='<script type="application/ld+json">';
  const startTag=html.indexOf(marker);
  assert.ok(startTag>=0,'JSON-LD missing: '+tour.slug);
  const endTag=html.indexOf('</script>',startTag+marker.length);
  assert.ok(endTag>startTag,'JSON-LD closing tag missing: '+tour.slug);
  const data=JSON.parse(html.slice(startTag+marker.length,endTag));
  assert.equal(data['@context'],'https://schema.org','schema context: '+tour.slug);
  assert.equal(data['@type'],['hotel','airport'].includes(tour.slug)?'Service':'TouristTrip','schema type: '+tour.slug);
  assert.equal(data.url,canonical,'schema URL mismatch: '+tour.slug);
  assert.ok(typeof data.name==='string'&&data.name.trim(),'schema name missing: '+tour.slug);
  assert.ok(typeof data.description==='string'&&data.description.trim(),'schema description missing: '+tour.slug);
  if(tour.slug!=='hotel') assert.ok(Array.isArray(data.image)&&data.image.length>0,'schema image missing: '+tour.slug);
  if(['hotel','airport'].includes(tour.slug)) assert.ok(typeof data.serviceType==='string'&&data.serviceType.trim(),'service type missing: '+tour.slug);
  if(['hotel','airport'].includes(tour.slug)) assert.deepEqual(data.areaServed.map(place=>place.name),['Dahab','Sharm El Sheikh','Nuweiba'],'service coverage mismatch: '+tour.slug);
  assert.equal(data.provider?.name,'REMY TRAVELS','provider mismatch: '+tour.slug);
  assert.equal(data.provider?.url,'https://remytravels.com/','provider URL mismatch: '+tour.slug);
 }
});

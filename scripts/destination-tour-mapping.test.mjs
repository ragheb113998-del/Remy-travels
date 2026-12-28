import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const catalog=JSON.parse(fs.readFileSync('tour-catalog.json','utf8'));
const map=JSON.parse(fs.readFileSync('destination-tour-map.json','utf8'));
const source=fs.readFileSync('assets/destination-page.js','utf8');
const valid=new Set(map.destinations);
const slugs=catalog.map(t=>t.slug);

test('every catalogue tour has one explicit destination or is deliberately excluded',()=>{
 const keys=Object.keys(map.assignments);
 assert.deepEqual([...keys].sort(),[...slugs].sort());
 for(const [slug,destination] of Object.entries(map.assignments)){
  assert.ok(destination===null||valid.has(destination),slug+' must map to a supported destination or null');
 }
 assert.equal(new Set(keys).size,keys.length,'tour slugs must be unique');
});


test('public machine-readable catalogue publishes the same explicit destination assignments',()=>{
 for(const tour of catalog){
  assert.equal(tour.destination,map.assignments[tour.slug]??null,tour.slug+' catalogue destination must match the canonical mapping');
  if(tour.destination!==null)assert.ok(valid.has(tour.destination),tour.slug+' must use a supported destination slug');
 }
});

test('destination cards never silently classify missing destinations as Dahab',()=>{
 assert.match(source,/fetch\('\/destination-tour-map\.json'/);
 assert.ok(source.includes("const mapped=liveDestination||assignments[tourSlug]||'';"));
 assert.doesNotMatch(source,/t\.destination\|\|'dahab'/);
 assert.match(source,/supportedDestinations\.has\(slug\)/);
});

test('all ten destination pages load the versioned shared renderer',()=>{
 for(const slug of map.destinations){
  const html=fs.readFileSync('destinations/'+slug+'/index.html','utf8');
  assert.match(html,/destination-page\.js\?v=4/,slug+' must load renderer v4');
  assert.match(html,new RegExp('data-slug="'+slug+'"'),slug+' must identify its destination');
 }
});

test('service catalogue entries are excluded from destination experience grids',()=>{
 assert.equal(map.assignments.airport,null);
 assert.equal(map.assignments.hotel,null);
 assert.equal(map.assignments.serabit,'st-catherine');
 assert.equal(map.assignments.marsa,'hurghada');
});

test('API never silently defaults an unassigned tour to Dahab',async()=>{
 const api=fs.readFileSync('functions/api/[[path]].js','utf8');
 assert.ok(api.includes('String(value ?? "").trim().toLowerCase()'));
 assert.ok(api.includes('destination: t.destination || null'));
 assert.ok(!api.includes('String(value || "dahab")'));
 assert.ok(!api.includes('destination: t.destination || "dahab"'));
});

test('tour detail breadcrumbs and related cards use the canonical destination map without a Dahab default',()=>{
 const live=fs.readFileSync('assets/remy-live-tour-sync.js','utf8');
 assert.match(live,/fetch\('\/destination-tour-map\.json'/);
 assert.ok(live.includes('const destinationFor=tour=>'));
 assert.ok(live.includes("String(tour?.destination||'').trim().toLowerCase()"));
 assert.ok(!live.includes("tour.destination||'dahab'"));
 assert.ok(!live.includes("item.destination||'dahab'"));
 assert.ok(live.includes('destinationFor(item)===destination'));
});

test('live tour sync keeps API data available when the optional destination map fails',()=>{
 const live=fs.readFileSync('assets/remy-live-tour-sync.js','utf8');
 assert.match(live,/Promise\.allSettled\(\[fetch\('\/api\/tours'/);
 assert.match(live,/apiResult\.status!=='fulfilled'\|\|!apiResult\.value\.ok/);
 assert.match(live,/destinationAssignments=\{\}/);
 assert.match(live,/REMY destination map unavailable; using live tour destinations/);
});

test('live tour sync rejects unsupported destination values from the optional map',()=>{
 const live=fs.readFileSync('assets/remy-live-tour-sync.js','utf8');
 assert.match(live,/new Set\(Array\.isArray\(mapData\.destinations\)/);
 assert.match(live,/allowedDestinations\.has\(value\)/);
 assert.match(live,/value===null\|\|\(typeof value==='string'/);
});

test('destination pages retain live API listings when the optional mapping file is unavailable',()=>{
 assert.match(source,/Promise\.allSettled\(\[/);
 assert.match(source,/response\.status!=='fulfilled'\|\|!response\.value\.ok/);
 assert.match(source,/REMY destination map unavailable; using live tour destinations/);
 assert.match(source,/const liveDestination=String\(t\.destination\|\|''\)/);
 assert.match(source,/const supportedDestinations=new Set\(\[/);
});


test('destination experience grids rely on the active-only public tours API',()=>{
 const api=fs.readFileSync('functions/api/[[path]].js','utf8');
 assert.ok(api.includes('FROM tours WHERE active = 1 ORDER BY destination, sort_order, name'));
 assert.ok(source.includes("!/^test(?:[-_ ]|$)/i.test(String(t.slug||''))"));
 assert.doesNotMatch(source,/active\.filter\(t=>t\.active===false/);
});

test('destination renderer version is consistent across all ten destination pages',()=>{
 for(const slug of map.destinations){
  const html=fs.readFileSync('destinations/'+slug+'/index.html','utf8');
  assert.match(html,/destination-page\.js\?v=4/,slug+' must use renderer v4');
 }
});


test('destination directory links resolve to the ten dedicated destination pages',()=>{
 const directory=fs.readFileSync('tours/index.html','utf8');
 for(const slug of map.destinations){
  assert.ok(directory.includes('href="/destinations/'+slug+'/"'),slug+' must have a direct destination-page link');
  const page=fs.readFileSync('destinations/'+slug+'/index.html','utf8');
  assert.ok(page.includes('data-slug="'+slug+'"'),slug+' destination page must expose its matching slug');
 }
 assert.ok(directory.includes(`href="/destinations/'+encodeURIComponent(slug)+'/"`));
 assert.ok(directory.includes("new URL('/destinations/'+encodeURIComponent(x.slug)+'/',location.origin).href"));
 assert.ok(!directory.includes('href="/?destination='));
});


test('destination structured data points to canonical destination landing pages',()=>{
 const directory=fs.readFileSync('tours/index.html','utf8');
 const marker='<script type="application/ld+json">';
 const start=directory.indexOf(marker);
 assert.notEqual(start,-1,'destination directory must publish its ItemList structured data');
 const contentStart=start+marker.length;
 const end=directory.indexOf('</script>',contentStart);
 const data=JSON.parse(directory.slice(contentStart,end));
 assert.equal(data.itemListElement.length,map.destinations.length);
 for(const item of data.itemListElement){
  const slug=new URL(item.url).pathname.split('/').filter(Boolean).pop();
  assert.ok(map.destinations.includes(slug),'structured-data URL must target a supported destination');
  assert.equal(item.url,'https://remytravels.com/destinations/'+slug+'/');
 }
});

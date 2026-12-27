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

test('destination cards never silently classify missing destinations as Dahab',()=>{
 assert.match(source,/fetch\('\/destination-tour-map\.json'/);
 assert.match(source,/t\.destination\|\|assignments\[tourSlug\]\|\|''/);
 assert.doesNotMatch(source,/t\.destination\|\|'dahab'/);
 assert.match(source,/!mapData\.destinations\.includes\(slug\)/);
});

test('service catalogue entries are excluded from destination experience grids',()=>{
 assert.equal(map.assignments.airport,null);
 assert.equal(map.assignments.hotel,null);
});

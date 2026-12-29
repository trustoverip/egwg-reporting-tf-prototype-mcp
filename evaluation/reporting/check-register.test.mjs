import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check } from './check-register.mjs';
const fixture = () => JSON.parse(readFileSync(new URL('./register.example.json', import.meta.url)));
test('synthetic register is structurally valid, not accepted', () => {
  assert.deepEqual(check(fixture()), {structural_check:'pass', included:1, acceptance:'not_evaluated'});
});
for (const [name, mutate] of [
  ['missing reference', r => r.claims[0].source_ids=['missing']],
  ['empty evidence', r => r.claims[0].source_ids=[]],
  ['pending review', r => r.claims[0].review='pending'],
  ['contradiction', r => r.claims[0].review='contradictory'],
  ['unknown date', r => r.claims[0].event_date=null],
  ['exclusive end', r => r.claims[0].event_date=r.period.end],
  ['before start', r => r.claims[0].event_date='2025-12-31'],
  ['invalid date', r => r.claims[0].event_date='2026-02-30'],
  ['plan as deliverable', r => r.claims[0].category='deliverables'],
  ['plan as accomplishment', r => r.claims[0].category='accomplishments'],
  ['category spelling bypass', r => r.claims[0].category='Deliverables'],
  ['cross-document chunk reference', r => r.sources[0].chunk_id='other-doc#chunk-001'],
  ['duplicate source', r => r.sources.push(r.sources[0])],
  ['duplicate claim', r => r.claims.push(r.claims[0])]
]) test(name, () => { const r=fixture(); mutate(r); assert.throws(()=>check(r)); });
test('unknown date may remain excluded', () => {
  const r=fixture(); r.claims[0].event_date=null; r.claims[0].include=false;
  assert.equal(check(r).included,0);
});
test('inclusive start', () => {
  const r=fixture(); r.claims[0].event_date=r.period.start; assert.equal(check(r).included,1);
});

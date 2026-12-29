import test from 'node:test';
import assert from 'node:assert/strict';
import {select} from './select.mjs';
const sha='a'.repeat(40),dir='zoom/toip/example';
const config={revision:sha,start:'2026-05-01',end:'2026-11-01',directories:[dir]};
const blob=(name,path=dir)=>({type:'blob',path:path+'/'+name,size:10,sha});
const tree=(...rows)=>({truncated:false,tree:rows});
test('exact scope, half-open interval, summary only and missing summary',()=>{
 const r=select(tree(blob('GMT20260501-120000_Recording.summary.md'),blob('GMT20260501-120000_Recording.transcript.vtt'),blob('GMT20260601-120000_Recording.cc.vtt'),blob('GMT20261101-120000_Recording.summary.md'),blob('GMT20260501-120000_Recording.summary.md',dir+'2')),config);
 assert.equal(r.recordings.length,2);assert.equal(r.months['2026-05'].summary_bytes,10);assert.equal(r.months['2026-06'].with_summary,0);assert.equal(r.months['2026-10'].observed,0);assert.equal(r.coverage,'not_established');
});
test('truncated tree rejected',()=>assert.throws(()=>select({truncated:true,tree:[]},config)));
test('duplicate path rejected',()=>{const b=blob('GMT20260501-120000_Recording.summary.md');assert.throws(()=>select(tree(b,b),config));});
test('invalid date and unknown names visible',()=>assert.equal(select(tree(blob('GMT20260230-120000_Recording.summary.md'),blob('unknown.md')),config).unclassified.length,2));
test('empty scope rejected',()=>assert.throws(()=>select(tree(),{...config,directories:[]})));
test('missing selected directory fails instead of returning false empty success',()=>assert.throws(()=>select(tree(),config),/selected directory/));
test('existing directory with metadata only never establishes coverage',()=>assert.equal(select(tree(blob('metadata.json')),config).coverage,'not_established'));
test('one misspelled directory among valid ones fails',()=>assert.throws(()=>select(tree(blob('metadata.json')),{...config,directories:[dir,dir+'-typo']}),/selected directory/));

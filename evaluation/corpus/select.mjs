import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const validDate = s => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
export function select(tree, config) {
  if(tree.truncated!==false || !Array.isArray(tree.tree)) throw Error('complete tree required');
  if(!/^[a-f0-9]{40}$/.test(config.revision) || !validDate(config.start) || !validDate(config.end) || config.start>=config.end || !Array.isArray(config.directories) || !config.directories.length || config.directories.some(d=>typeof d!=='string'||!/^zoom\/[a-z0-9_/-]+$/.test(d)||d.split('/').some(p=>!p||p==='..'))) throw Error('invalid selection');
  const seen=new Set(), groups=new Map(), unknown=[];
  for(const e of tree.tree) {
    if(e.type!=='blob') continue;
    const dir=e.path.slice(0,e.path.lastIndexOf('/'));
    if(!config.directories.includes(dir)) continue;
    if(seen.has(e.path)||!Number.isSafeInteger(e.size)||e.size<0||!/^[a-f0-9]{40}$/.test(e.sha)) throw Error('invalid or duplicate blob');
    seen.add(e.path);
    const name=e.path.slice(dir.length+1);
    if(name==='metadata.json') continue;
    const m=/^GMT(\d{4})(\d{2})(\d{2})-(\d{6})_Recording(.*)$/.exec(name);
    const date=m&&m.slice(1,4).join('-');
    if(!m||!validDate(date)||!/^([01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(m[4])) {unknown.push(e.path);continue;}
    if(date<config.start||date>=config.end) continue;
    const id=dir+'/'+m[1]+m[2]+m[3]+'-'+m[4];
    const g=groups.get(id)||{id,date,summaries:[],excluded_files:0};
    if(m[5]==='.summary.md') g.summaries.push({path:e.path,blob:e.sha,bytes:e.size}); else g.excluded_files++;
    groups.set(id,g);
  }
  if(config.directories.some(d=>![...seen].some(p=>p.startsWith(d+'/')))) throw Error('selected directory has no files in tree');
  const recordings=[...groups.values()].sort((a,b)=>a.id.localeCompare(b.id));
  const months={};
  for(let d=new Date(config.start.slice(0,7)+'-01');d.toISOString().slice(0,10)<config.end;d.setUTCMonth(d.getUTCMonth()+1)) months[d.toISOString().slice(0,7)]={observed:0,with_summary:0,summary_bytes:0};
  for(const g of recordings){const m=months[g.date.slice(0,7)];m.observed++;if(g.summaries.length)m.with_summary++;m.summary_bytes+=g.summaries.reduce((n,s)=>n+s.bytes,0);}
  return {revision:config.revision,period:{start:config.start,end:config.end},directories:[...config.directories].sort(),months,recordings,unclassified:unknown.sort(),coverage:'not_established',authorization:'not_evaluated',confluence:'requires_page_level_review'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{if(process.argv.length!==4)throw Error('provide tree and config JSON');console.log(JSON.stringify(select(...process.argv.slice(2).map(p=>JSON.parse(readFileSync(p,'utf8')))),null,2));}catch(e){console.error(e.message);process.exitCode=1;}
}

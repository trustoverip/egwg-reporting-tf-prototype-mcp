import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const nonempty = x => typeof x === 'string' && x.trim().length > 0;
const date = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x;

export function check(r) {
  if (!r || !date(r.period?.start) || !date(r.period?.end) ||
      r.period.start >= r.period.end || !Array.isArray(r.sources) ||
      !Array.isArray(r.claims) || !Array.isArray(r.gaps) ||
      !r.gaps.every(nonempty)) throw new Error('invalid register or period');
  const sources = new Set();
  for (const s of r.sources) {
    if (!s || ![s.id,s.document_id,s.chunk_id,s.locator,s.passage].every(nonempty) ||
        !s.chunk_id.startsWith(`${s.document_id}#`) ||
        sources.has(s.id)) throw new Error('invalid or duplicate source');
    sources.add(s.id);
  }
  const claims = new Set();
  for (const c of r.claims) {
    if (!c || ![c.id,c.text,c.category].every(nonempty) || claims.has(c.id) ||
        !['accomplishments','deliverables','decisions','activity','progress','challenges','priorities'].includes(c.category) ||
        !['discussion','plan','decision','activity','completed'].includes(c.status) ||
        !['supported','unsupported','contradictory','pending'].includes(c.review) ||
        typeof c.include !== 'boolean' || !Array.isArray(c.source_ids) ||
        new Set(c.source_ids).size !== c.source_ids.length ||
        !c.source_ids.every(id => sources.has(id)) ||
        !(c.event_date === null || date(c.event_date))) throw new Error('invalid claim');
    claims.add(c.id);
    if (c.include && (c.review !== 'supported' || !c.source_ids.length ||
        c.event_date === null || c.event_date < r.period.start ||
        c.event_date >= r.period.end)) throw new Error('ineligible included claim');
    if (c.include && ['accomplishments','deliverables'].includes(c.category) && c.status !== 'completed')
      throw new Error('non-completion in accomplishments or deliverables');
  }
  return { structural_check: 'pass', included: r.claims.filter(c => c.include).length,
    acceptance: 'not_evaluated' };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('provide one register path');
    console.log(JSON.stringify(check(JSON.parse(readFileSync(process.argv[2], 'utf8')))));
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}

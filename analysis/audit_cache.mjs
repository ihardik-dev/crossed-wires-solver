// Replay an actual solver in the SDK. Only identical, previously graded histories count.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execute } from '../.sdk/solver-lab.mjs';
import { loadSuites } from './suites.mjs';
import { loadSample } from './sample.mjs';
import { hash } from '../.sdk/build.mjs';

const read = path => readFileSync(path, 'utf8');
const json = path => JSON.parse(read(path));
const root = '.setofeyes';
const checks = json(join(root, 'checks.json'));
const known = Object.assign({}, ...Object.values(loadSuites()).map(s => s.labels));
const ids = readdirSync(join(root, 'samples')).filter(f => /^[a-f0-9]{16}\.json$/.test(f))
  .map(f => f.slice(0,16)).filter(id => !known[id]).sort();
const source = read(process.argv[2] || 'solver.js');
const out = join(root,'audit-'+hash(source).slice(0,12)+'-'+Date.now()+'.json');
const records = {};
for (let i=0; i<ids.length; i+=12) {
  const rows = await execute(ids.slice(i,i+12), loadSample, source);
  for (const {id,result,error} of rows) {
    const correct = result && checks[hash(id+JSON.stringify(result))];
    records[id] = {answer:result?.answer, correct:correct ?? null, error};
  }
  writeFileSync(out,JSON.stringify(records,null,2)+'\n');
  console.log(Object.keys(records).length,'/',ids.length);
}
const values = Object.values(records);
console.log('Audited',values.length,'samples. Report',out,'passed',values.filter(r=>r.correct===true).length,
  'failed',values.filter(r=>r.correct===false).length,'errors',values.filter(r=>r.error).length);

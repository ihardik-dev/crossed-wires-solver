// Export only practice answers and negative verdicts from an isolated
// SDK batch. Timeouts are failures in the denominator but have no label.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { loadSuites } from './suites.mjs';

const solver='solver-v22.js';
const digest=createHash('sha256').update(readFileSync(solver)).digest('hex');
const normalizedDigest=createHash('sha256').update(
  readFileSync(solver,'utf8').replaceAll('\r\n','\n')).digest('hex');
const file=join('.setofeyes','practice-'+digest.slice(0,16),'practice.jsonl');
const labels={}, failures=[];
const ids=new Set(Object.entries(loadSuites()).filter(([name])=>name!=='holdout')
  .flatMap(([,suite])=>Object.keys(suite.labels)));
let attempts=0,passes=0;
for(const line of readFileSync(file,'utf8').trim().split(/\r?\n/)){
  if(attempts===100)break;
  const row=JSON.parse(line);
  if(row.digest!==digest || !/^[a-f0-9]{16}$/.test(row.id))throw Error('Invalid run record');
  if(!row.fresh)continue;
  if(ids.has(row.id))throw Error('Repeated sample '+row.id);
  ids.add(row.id);
  attempts++;
  if(row.timeout) {
    failures.push(row.id);
    continue;
  }
  if(!Number.isInteger(row.answer) || row.answer<0 || row.answer>11 ||
     typeof row.correct!=='boolean')throw Error('Missing verdict');
  if(row.correct)passes++;
  labels[row.id]={[row.correct?'truePlug':'falsePlug']:row.answer,batch:'v22'};
}
console.log({attempts,passes,incorrect:attempts-passes-failures.length,timeouts:failures.length});
if(process.argv.includes('--export')){
  if(attempts!==100)throw Error('Expected exactly 100 fresh attempts');
  writeFileSync('holdout_labels.json',JSON.stringify(labels,null,2)+'\n');
  writeFileSync('holdout_results.json',JSON.stringify({solver,digest,normalizedDigest,attempts,passes,timeouts:failures},null,2)+'\n');
}

// Convert the four local QuickJS summaries to a compact paired ledger.
// Labels are stored zero-based. All plug numbers in this CSV are one-based.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadSuites } from './suites.mjs';

const suites = loadSuites();
const versions = ['v20','v21','v22','v23'];
const header = ['suite','id','correct_plug','excluded_plug',
  ...versions.flatMap(v=>[v+'_plug',v+'_status',v+'_ms'])];
const lines = [header.join(',')];

for (const suite of ['dev','replay','cache','practice']) {
  const {labels} = suites[suite];
  const tables = versions.map(version=>{
    const prefix = version==='v22' && suite==='replay' ? 'isolated-' : '';
    const log = readFileSync('.setofeyes/'+version+'-'+prefix+suite+'.log','utf8');
    const records = new Map();
    for (const line of log.split(/\r?\n/)) {
      const parsed = line.match(/^(PASS|MISS|AVOID|SAME!|TIMEOUT)\s+([a-f0-9]{16})\s+\[.*?\]\s+(?:pred=P(\d+) .*? )?\(?(\d+)ms/);
      if(!parsed)continue;
      const [,status,id,p,ms] = parsed;
      if(records.has(id) || !Object.hasOwn(labels,id))throw Error('Unexpected board '+id);
      const l=labels[id];
      const expected=!p?'TIMEOUT':l.truePlug!=null ?
        (+p===l.truePlug+1?'PASS':'MISS'):(+p===l.falsePlug+1?'SAME!':'AVOID');
      if(status!==expected)throw Error('Inconsistent status '+id);
      const result={PASS:'correct',MISS:'wrong','SAME!':'wrong',AVOID:'unresolved',TIMEOUT:'timeout'}[status];
      records.set(id,[p || '',result,ms]);
    }
    if(records.size!==Object.keys(labels).length)throw Error('Incomplete '+version+' '+suite);
    return records;
  });
  for(const [id,l] of Object.entries(labels)){
    lines.push([suite,id,l.truePlug==null?'':l.truePlug+1,l.falsePlug==null?'':l.falsePlug+1,
      ...tables.flatMap(t=>t.get(id))].join(','));
  }
}
writeFileSync('analysis/paired-results.csv',lines.join('\n')+'\n');
console.log('Exported',lines.length-1,'distinct boards');

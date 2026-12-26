// Run practice verification against an immutable candidate in a separate
// working directory. This never replaces solver.js or requests paid AI.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [candidate, countText] = process.argv.slice(2);
const count = Number(countText);
if (!candidate || !Number.isInteger(count) || count < 1 || count > 100)
  throw Error('Usage: node analysis/verify_candidate.mjs solver-v22.js 10 (uses practice quota)');
const code = readFileSync(candidate);
const digest = createHash('sha256').update(code).digest('hex');
const cache = '.setofeyes';
const work = join(cache, 'practice-' + digest.slice(0,16));
const local = join(work,cache);
mkdirSync(join(local,'samples'),{recursive:true});
const log = join(work,'practice.jsonl');
const known = new Set(readdirSync(join(cache,'samples')).map(file=>file.slice(0,16)));
if (existsSync(log)) {
  for (const row of readFileSync(log,'utf8').trim().split(/\r?\n/)) known.add(JSON.parse(row).id);
}
const read = path => JSON.parse(readFileSync(path,'utf8'));
const checks = join(cache,'checks.json');
for (const file of ['setofeyes.json','expected.json']) copyFileSync(file,join(work,file));
copyFileSync(join(cache,'version.json'),join(local,'version.json'));
writeFileSync(join(work,'solver.js'),code);
console.log('Frozen SHA256',digest);
for(let i=0;i<count;i++){
  if (!readFileSync(join(work,'solver.js')).equals(code)) throw Error('Candidate changed');
  const before = new Set(readdirSync(join(local,'samples')));
  const result = spawnSync(process.execPath,[resolve('.sdk/cli.mjs'),'verify'],{
    cwd:work, encoding:'utf8', timeout:180000
  });
  if(result.error)throw result.error;
  const line=result.stdout.trim().split(/\r?\n/).at(-1);
  if(!line?.startsWith('{')) {
    const added = readdirSync(join(local,'samples')).filter(f=>!before.has(f));
    if (/Time limit reached/.test(result.stderr) && added.length===1) {
      const id=added[0].slice(0,16);
      appendFileSync(log,JSON.stringify({id,timeout:true,fresh:!known.has(id),digest})+'\n');
      known.add(id);
      console.log('Timeout',i+1);
      continue;
    }
    throw Error(result.stderr.trim() || 'No practice response');
  }
  const row=JSON.parse(line);
  if (!/^[a-f0-9]{16}$/.test(row.id) || typeof row.correct!=='boolean' ||
      !Number.isInteger(row.answer) || row.answer<0 || row.answer>=12 ||
      result.status!==(row.correct?0:1)) throw Error('Invalid SDK verdict');
  const fresh=!known.has(row.id);
  appendFileSync(log,JSON.stringify({...row,fresh,digest})+'\n');
  known.add(row.id);
  const sample=join('samples',row.id+'.json');
  const player=read(join(local,sample)).digest;
  if(!/^[a-f0-9]{64}$/.test(player))throw Error('Invalid player digest');
  for(const file of [sample,player+'.txt']){
    const dest=join(cache,file);
    if(!existsSync(dest))copyFileSync(join(local,file),dest);
  }
  const combined={...(existsSync(checks)?read(checks):{}),...read(join(local,'checks.json'))};
  const temp = checks+'.'+process.pid+'.tmp';
  writeFileSync(temp,JSON.stringify(combined));
  renameSync(temp,checks);
  console.log('Verified',i+1,fresh?'fresh':'duplicate');
}
console.log('Saved results in',log);

// Native diagnostic for the trusted local v23 only. Compare identical
// searches with different sample counts, without a wall-clock cutoff.
// QuickJS benchmarks are still required to evaluate the actual solver.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { loadSuites } from './suites.mjs';

const api = new Function(readFileSync('solver-v23.js','utf8')+
  '\nreturn {strip,findLight,walk,connect}')();
const {labels,folder}=loadSuites().dev;
const rows=[];
for (const [id,label] of Object.entries(labels)) {
  let bulb;
  const frames=[];
  for (let i=0;i<16;i++) {
    const pixels=await sharp(join(folder,id,'ms'+200*i+'.png')).ensureAlpha().raw().toBuffer();
    const image={width:720,pixels};
    if (!i) bulb=api.findLight(image);
    frames.push(api.strip(image));
  }
  const paths=[4,8,16].map(n=>api.walk(frames,720,bulb,1,6,4,0,16/n,Infinity).plug);
  const result=api.connect(frames,720,bulb,Infinity);
  rows.push({id,label,paths:[...paths,result.plug]});
}
for (const [j,name] of ['4 frames','8 frames','16 frames','bidirectional'].entries()) {
  const passes=rows.filter(r=>r.paths[j]===r.label.truePlug).length;
  const wrong=rows.filter(r=>r.paths[j]===r.label.falsePlug).length;
  const skipped=rows.filter(r=>r.paths[j]<0).length;
  const avoided=rows.filter(r=>r.label.falsePlug!=null && r.paths[j]>=0 && r.paths[j]!==r.label.falsePlug).length;
  console.log(name,{passes,wrong,skipped,avoided});
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const W = 720, H = 370, cyan = 0xfff2e37c;

// Two wires cross halfway down. Their centers move in opposite phases.
// The last 45 pixels at either end are fixed to the plug or bulb.
function crossing(stop = H) {
  return Array.from({length:16}, (_,i) => {
    const frame = new Uint32Array(W*H);
    for (let y = 0; y < stop; y++) {
      const t = Math.max(0,Math.min(1,(y-45)/(H-90)));
      const offset = 120*t+8*Math.sin(2*Math.PI*i/16)*Math.sin(Math.PI*t);
      for (const x of [270+offset,390-offset]) {
        const k = y*W+Math.round(x);
        frame.fill(cyan,k-2,k+2);
      }
    }
    return frame;
  });
}

for (const version of [20,21,22]) {
  const source = readFileSync('solver-v'+version+'.js','utf8');
  const { orbitTrace, solveFromFrames } = runInNewContext(
    source+'\n;({orbitTrace,solveFromFrames})', {}
  );
  test('v'+version+' fits the SDK and connects the moving crossing in both directions', () => {
    assert.ok(Buffer.byteLength(source) <= 65536);
    const frames = crossing();
    for (const [from,to,dir] of [[4,6,1],[6,4,-1]]) {
      const res = orbitTrace(frames,W,from,dir,Infinity,4,5,16,0);
      assert.equal(res[0]?.p,to);
    }
    const shifted = frames.slice(3).concat(frames.slice(0,3));
    assert.equal(solveFromFrames(shifted,W,4,0).plug,6);
  });

  test('v'+version+' respects expired deadlines and reports unfinished paths', () => {
    const frames = crossing(310);
    assert.equal(orbitTrace(frames,W,4,1,0).length,0);
    const result = solveFromFrames(frames,W,4,0);
    assert.equal(result.plug,6);
    assert.ok(result.phaseLogs.some(s=>String(s).startsWith('partial@')));
  });
}

const v23=runInNewContext(readFileSync('solver-v23.js','utf8')+
  '\n;({walk,overlap,indexPath,findLight,strip})',{});
test('v23 matches opposite directions only when spatial and motion coordinates agree',()=>{
  const point={x:40,y:90,u:1,v:0,a:-4,b:3};
  const bins=v23.indexPath(point);
  assert.equal(v23.overlap(bins,point),0);
  assert.equal(v23.overlap(bins,{...point,u:-1}),1);
  assert.equal(v23.overlap(bins,{...point,u:-1,a:5}),0);
  assert.equal(v23.overlap(bins,{...point,u:-1,y:100}),0);
});

test('v23 detects the active column and traces a synthetic wire in both directions',()=>{
  const pixels=new Uint32Array(W*560);
  pixels[40*W+630]=0xff33ddff;
  for(let y=80;y<446;y++)pixels.fill(cyan,y*W+628,y*W+632);
  const image={pixels:new Uint8ClampedArray(pixels.buffer),width:W};
  const frames=Array(16).fill(v23.strip(image));
  assert.equal(v23.findLight(image),10);
  for(const d of [1,-1])assert.equal(v23.walk(frames,W,10,d,6,4,0,1,Infinity).plug,10);
});

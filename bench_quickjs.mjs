// Browser-free QuickJS benchmark harness for Crossed Wires solver.js
// Usage:
//   node bench_quickjs.mjs                 (runs all rounds in verified_labels.json)
//   node bench_quickjs.mjs --batch v13     (filter by batch: init, v10.1, v11, v12, v13)
//   node bench_quickjs.mjs --limit 10      (run first N rounds)
//   node bench_quickjs.mjs --id 2586cbb3  (filter by ID prefix, repeat for multiple rounds)
//   node bench_quickjs.mjs --solver foo.js (test an alternate solver file)
//   node bench_quickjs.mjs --suite replay  (render offline with analysis/render_replays.mjs first)
//   node bench_quickjs.mjs --rotate 3      (start 600 ms later in the motion cycle)
//
// Needs only sharp + quickjs-emscripten-core (no Chromium, no SetOfEyes login, no quota).

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadSuites } from './analysis/suites.mjs';
import sharp from 'sharp';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-singlefile-cjs-release-sync';

const args = process.argv.slice(2);
function getArg(flag, fallback = null) {
  const i = args.indexOf(flag);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
}

const solverPath = getArg('--solver', 'solver.js');
const batchFilter = getArg('--batch');
const idFilters = args.flatMap((arg, i) => arg === '--id' ? [args[i + 1]] : []);
if (idFilters.some((id) => !id || id.startsWith('--'))) {
  console.error('Supply a round ID or prefix after each --id.');
  process.exit(1);
}
const limit = Number(getArg('--limit', '0'));

const source = readFileSync(solverPath, 'utf8');
const byteLen = Buffer.byteLength(source, 'utf8');
if (byteLen > 65536) {
  console.error(`ERROR: ${solverPath} is ${byteLen} bytes (limit: 65,536 bytes)`);
  process.exit(1);
}

const suite = getArg('--suite', 'dev');
const suites = loadSuites();
if (!Object.hasOwn(suites,suite)) throw Error('Choose dev, replay, practice or cache');
const rotate = Number(getArg('--rotate', '0'));
if (!Number.isInteger(rotate) || rotate < 0 || rotate >= 16) throw Error('Rotation must be 0–15');
const {folder,labels} = suites[suite];
const TIMES = Array.from({length:16}, (_,i) => i*200);
let ids = Object.keys(labels).filter((id) => {
  if (batchFilter && labels[id].batch !== batchFilter) return false;
  if (idFilters.length && !idFilters.some((prefix) => id.startsWith(prefix))) return false;
  return true;
});
if (limit > 0) ids = ids.slice(0, limit);

if (ids.length === 0) {
  console.error('No matching verified rounds found.');
  process.exit(1);
}

for (const id of ids) {
  if (!TIMES.every(ms => existsSync(join(folder,id,`ms${ms}.png`))))
    throw Error('Incomplete frames for '+id+(suite !== 'dev' ? '. Run node analysis/render_replays.mjs first.' : ''));
}
console.log(`Benchmarking ${solverPath} (${byteLen} / 65536 bytes) on ${ids.length} ${suite} rounds (rotation ${rotate})...\n`);

const QuickJS = await newQuickJSWASMModuleFromVariant(variant);

async function loadFrames(id) {
  const frames = [];
  for (const ms of TIMES) {
    const p = join(folder, id, `ms${(ms + rotate*200) % 3200}.png`);
    const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    frames.push({ ms, width: info.width, height: info.height, pixels: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) });
  }
  return frames;
}

function plugFromX(x) {
  return Math.max(0, Math.min(11, Math.round((x - 29.5) / 60)));
}

async function runOne(id) {
  const frames = await loadFrames(id);
  const rt = QuickJS.newRuntime();
  rt.setMemoryLimit(32 * 1024 * 1024); // 32 MiB real sandbox limit
  const vm = rt.newContext();

  const tStart = performance.now();
  const deadline = tStart + 1500;
  let curTime = 0;
  let clicked = null;
  const logs = [];
  let waitMs = 0;
  let deadlineExceeded = false;
  let makeU8C;
  let solveFn;
  rt.setInterruptHandler(() => {
    if (performance.now() < deadline) return false;
    deadlineExceeded = true;
    return true;
  });

  try {
    const evalRes = vm.evalCode(source, solverPath);
    if (evalRes.error) {
      const err = vm.dump(evalRes.error);
      evalRes.error.dispose();
      throw new Error(typeof err === 'string' ? err : JSON.stringify(err));
    }
    evalRes.value.dispose();

    const setNum = (obj, key, val) => {
      const h = vm.newNumber(val);
      vm.setProp(obj, key, h);
      h.dispose();
    };
    const makeU8CRes = vm.evalCode('(ab) => new Uint8ClampedArray(ab)', 'u8c-helper');
    if (makeU8CRes.error) {
      const err = vm.dump(makeU8CRes.error);
      makeU8CRes.error.dispose();
      throw new Error(String(err));
    }
    makeU8C = makeU8CRes.value;

    solveFn = vm.getProp(vm.global, 'solve');
    for (let step = 0; step < 200 && clicked === null; step++) {
      if (performance.now() >= deadline) {
        deadlineExceeded = true;
        break;
      }

      const fIdx = Math.min(frames.length - 1, Math.round(curTime / 200));
      const fr = frames[fIdx];

      const ch = vm.newObject();
      setNum(ch, 'remaining', Math.max(0, 30000 - curTime));

      const obsFn = vm.newFunction('observe', () => {
        const obj = vm.newObject();
        setNum(obj, 'width', fr.width);
        setNum(obj, 'height', fr.height);
        setNum(obj, 'time', curTime);
        const ab = vm.newArrayBuffer(fr.pixels.buffer.slice(fr.pixels.byteOffset, fr.pixels.byteOffset + fr.pixels.byteLength));
        const arrRes = vm.callFunction(makeU8C, vm.undefined, ab);
        ab.dispose();
        if (arrRes.error) {
          const err = vm.dump(arrRes.error);
          arrRes.error.dispose();
          obj.dispose();
          throw new Error('Uint8ClampedArray failed: ' + String(err));
        }
        vm.setProp(obj, 'pixels', arrRes.value);
        arrRes.value.dispose();
        return obj;
      });
      vm.setProp(ch, 'observe', obsFn);
      obsFn.dispose();

      const waitFn = vm.newFunction('wait', (msHandle) => {
        waitMs = Math.max(20, vm.getNumber(msHandle));
      });
      vm.setProp(ch, 'wait', waitFn);
      waitFn.dispose();

      const clickFn = vm.newFunction('click', (xHandle, yHandle) => {
        clicked = { x: vm.getNumber(xHandle), y: vm.getNumber(yHandle), plug: plugFromX(vm.getNumber(xHandle)) };
      });
      vm.setProp(ch, 'click', clickFn);
      clickFn.dispose();

      const logFn = vm.newFunction('log', (valHandle) => {
        logs.push(vm.dump(valHandle));
      });
      vm.setProp(ch, 'log', logFn);
      logFn.dispose();

      waitMs = 0;
      const callRes = vm.callFunction(solveFn, vm.undefined, ch);
      ch.dispose();
      if (callRes.error) {
        const err = vm.dump(callRes.error);
        callRes.error.dispose();
        throw new Error(typeof err === 'string' ? err : JSON.stringify(err));
      }
      callRes.value.dispose();

      if (clicked !== null) break;
      curTime += waitMs > 0 ? waitMs : 200;
      if (curTime > 30000) {
        deadlineExceeded = true;
        break;
      }
    }
  } catch (error) {
    if (!deadlineExceeded) throw error;
  } finally {
    solveFn?.dispose();
    makeU8C?.dispose();
    vm.dispose();
    rt.dispose();
  }

  const elapsed = performance.now() - tStart;
  return {
    clicked,
    logs,
    elapsedMs: Math.round(elapsed),
    deadlineExceeded: deadlineExceeded || elapsed >= 1500,
  };
}

const trueTot = ids.filter((id) => 'truePlug' in labels[id]).length;
const falseTot = ids.length - trueTot;
let trueOk = 0, falseAvoided = 0;
let timeouts = 0, errors = 0;

for (const id of ids) {
  const lbl = labels[id];
  try {
    const res = await runOne(id);
    if (res.deadlineExceeded || !res.clicked) {
      timeouts++;
      console.log(`TIMEOUT ${id} [${lbl.batch}] (${res.elapsedMs}ms)`);
      continue;
    }
    const p = res.clicked.plug;
    let status = '';
    if ('truePlug' in lbl) {
      const ok = p === lbl.truePlug;
      if (ok) trueOk++;
      status = ok ? 'PASS  ' : 'MISS  ';
      console.log(`${status} ${id} [${lbl.batch}] pred=P${p + 1} true=P${lbl.truePlug + 1} ${res.elapsedMs}ms ${JSON.stringify(res.logs)}`);
    } else {
      const avoided = p !== lbl.falsePlug;
      if (avoided) falseAvoided++;
      status = avoided ? 'AVOID ' : 'SAME! ';
      console.log(`${status} ${id} [${lbl.batch}] pred=P${p + 1} !=P${lbl.falsePlug + 1} ${res.elapsedMs}ms ${JSON.stringify(res.logs)}`);
    }
  } catch (err) {
    errors++;
    console.log(`ERROR   ${id} [${lbl.batch}]: ${err.message}`);
  }
}

console.log('\n--- SUMMARY ---');
if (trueTot) console.log(`TRUE pass:     ${trueOk}/${trueTot} (${((100 * trueOk) / trueTot).toFixed(1)}%)`);
if (falseTot) console.log(`FALSE avoided: ${falseAvoided}/${falseTot} (${((100 * falseAvoided) / falseTot).toFixed(1)}%)`);
console.log(`Timeouts:      ${timeouts}`);
console.log(`Errors:        ${errors}`);
console.log(`Confirmed correct: ${trueOk}/${ids.length}; unresolved: ${falseAvoided}; known misses: ${ids.length - trueOk - falseAvoided - timeouts - errors}`);
if (timeouts || errors) process.exitCode = 1;
console.log(`Solver size:   ${byteLen} / 65536 bytes`);

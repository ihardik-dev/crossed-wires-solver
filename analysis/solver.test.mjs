import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { loadSuites } from './suites.mjs';

const source = readFileSync('solver-v19.js','utf8');
const width = 720;
const height = 370;
const cyan = 0xfff2e37c;
function solver() {
  return runInNewContext(source + '\n;({solveFromFrames,minRaw8,detectBulb})', {});
}

test('all suites are disjoint and have both kinds of labels', () => {
  const suites = loadSuites();
  for (const [name, {labels}] of Object.entries(suites)) {
    const rows = Object.values(labels);
    assert.ok(rows.some(l => 'truePlug' in l),name);
    assert.ok(rows.some(l => 'falsePlug' in l),name);
  }
});

test('solid pixels preserve the minimum, including a dimmer or missing observation', () => {
  const {minRaw8} = solver();
  const frames = Array.from({length:8}, () => new Uint32Array(1).fill(cyan));
  const score = () => minRaw8(...frames,1,0,0,0,0,0,0,0);
  assert.equal(score(),389);
  for (const frame of frames) {
    frame[0] = 0xffaa9933;
    assert.equal(score(),170+153-80);
    frame[0] = 0;
    assert.equal(score(),0);
    frame[0] = cyan;
  }
});

test('the bulb detector handles all twelve columns', () => {
  const {detectBulb} = solver();
  for (let bulb=0; bulb<12; bulb++) {
    const pixels = new Uint32Array(width*72);
    pixels[width*32+30+60*bulb] = 0xff22ccee;
    assert.equal(detectBulb(width,72,new Uint8Array(pixels.buffer)),bulb);
  }
});

function wire(stop, shift) {
  const frame = new Uint32Array(width*height);
  for (let y=0; y<stop; y++) {
    const fraction = Math.min(1, Math.max(0,(y-40)/220));
    const x = 330 + Math.round(shift * fraction);
    frame.fill(cyan,y*width+x-2,y*width+x+2);
  }
  return Array(16).fill(frame);
}

test('completed traces outrank partial evidence', () => {
  const result = solver().solveFromFrames(wire(height,60),width,5,0);
  assert.equal(result.plug,6);
  assert.ok(!result.phaseLogs.some(tag => tag.startsWith('partial')));
});

test('a broken trace falls back to the nearest plug at its furthest point', () => {
  const result = solver().solveFromFrames(wire(310,60),width,5,0);
  assert.equal(result.plug,6);
  assert.ok(result.phaseLogs.some(tag => tag.startsWith('partial')));
});

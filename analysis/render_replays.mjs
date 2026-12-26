// Render the SDK's public display offline. No solver, account or network required.
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { buildPlayer } from '../.sdk/draw-build.mjs';
import { loadSuites } from './suites.mjs';
import { loadSample } from './sample.mjs';

const cache = '.setofeyes';
const suites = loadSuites();
const requested = process.argv.slice(2);
const names = requested.length ? requested : Object.keys(suites).filter(name => name !== 'dev');
const ids = names.flatMap(name => {
  if (!Object.hasOwn(suites, name) || name === 'dev') throw Error('Choose replay, practice or cache');
  return Object.keys(suites[name].labels);
});
const entry = `
import {runRound} from './.sdk/round.mjs';
window.renderFrames = async payload => {
  const frames = [];
  const canvas = document.createElement('canvas');
  let tick = 0;
  const result = await runRound({...payload, capture:{times:[],end:3020}}, {
    signal: AbortSignal.timeout(20000), display(image) {
      if (tick++ % 10) return;
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext('2d').putImageData(image, 0, 0);
      frames.push(canvas.toDataURL('image/png').split(',')[1]);
    }
  });
  if (result.failure || frames.length !== 16) throw Error(result.failure || 'Incomplete display');
  return frames;
};`;
const bundle = await build({
  stdin: {contents:entry, resolveDir:process.cwd()}, bundle:true, format:'esm',
  write:false, platform:'browser', external:['fs','path','crypto']
});
const files = new Map([
  ['/', '<!doctype html><body><script type="module" src="/render.js"></script>'],
  ['/render.js', bundle.outputFiles[0].text],
  ['/assets/challenge-v1.js', Buffer.from(await buildPlayer())]
]);
const origin = 'https://local.setofeyes.invalid';
const browser = await chromium.launch({
  ...(process.env.SETOFEYES_BROWSER_PATH ? {executablePath:process.env.SETOFEYES_BROWSER_PATH}
    : {channel:process.env.SCREEN_BROWSER || 'chrome'}),
  headless:true, chromiumSandbox:true, args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']
});
try {
  const context = await browser.newContext({offline:true, serviceWorkers:'block', acceptDownloads:false});
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || !files.has(url.pathname)) return route.abort();
    return route.fulfill({contentType:url.pathname === '/' ? 'text/html' : 'text/javascript', body:files.get(url.pathname)});
  });
  await context.routeWebSocket('**/*', ws => ws.close());
  const page = await context.newPage();
  await page.goto(origin);
  for (const id of ids) {
    const dir = join(cache, 'frames', id);
    const paths = Array.from({length:16}, (_,i) => join(dir, 'ms'+(i*200)+'.png'));
    if (paths.every(p => existsSync(p))) continue;
    const frames = await page.evaluate(payload => window.renderFrames(payload), loadSample(id));
    mkdirSync(dir, {recursive:true});
    frames.forEach((data,i) => writeFileSync(paths[i], Buffer.from(data,'base64')));
    console.log('Rendered', id);
  }
} finally {
  await browser.close();
}

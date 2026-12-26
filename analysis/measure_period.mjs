// Render the SDK's public display offline. No solver, account or network required.
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { buildPlayer } from '../.sdk/draw-build.mjs';
import { loadSuites } from './suites.mjs';
import { loadSample } from './sample.mjs';

const ids=Object.keys(loadSuites().dev.labels).slice(0,5);
const entry = `
import {runRound} from './.sdk/round.mjs';
window.renderFrames = async payload => {

  let first;
  const errors=[];
  const result=await runRound({...payload,capture:{times:[],end:6820}},{
    signal:AbortSignal.timeout(30000), display(image){
      const pixels=image.data;
      if(!first)first=pixels.slice();
      let diff=0;
      for(let i=4*image.width*80+1;i<4*image.width*445;i+=4)
        diff+=Math.abs(first[i]-pixels[i]);
      errors.push(diff);
    }
  });
  if(result.failure)throw Error(result.failure);
  return errors;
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

    const errors=await page.evaluate(payload=>window.renderFrames(payload),loadSample(id));
    const minima=errors.map((error,i)=>({ms:20*i,error})).filter(
      ({error},i)=>error<errors[i-1] && error<errors[i+1]
    ).sort((a,b)=>a.error-b.error).slice(0,3);
    console.log(id,minima,'max',Math.max(...errors));
  }
}finally{
  await browser.close();
}

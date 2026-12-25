import {createServer} from 'node:http'
import {existsSync,readFileSync} from 'node:fs'
import {basename} from 'node:path'
import {build} from 'esbuild'
import {buildPlayer} from './draw-build.mjs'
import {runtime,hash} from './build.mjs'

// Package the same QuickJS host and workers used for official evaluations.
// Neither solver.js nor a downloaded game is imported into Node or the page.
async function assets() {
  const built=await build({
    entryPoints:{lab:runtime('lab-client.mjs'),solver:runtime('live.worker.mjs')},
    bundle:true,write:false,format:'esm',splitting:true,platform:'browser',target:'es2020',
    external:['fs','path','crypto'],outdir:'lab-assets',
  })
  const files=new Map(built.outputFiles.map(f=>['/'+basename(f.path),Buffer.from(f.contents)]))
  files.set('/assets/challenge-v1.js',Buffer.from(await buildPlayer()))
  return files
}

export async function execute(ids,get,source,ai) {
  const {chromium}=await import('playwright-core')
  const files=await assets()
  const origin='https://local.setofeyes.invalid'
  const env=Object.fromEntries(['PATH','SystemRoot','USERPROFILE','TEMP','TMP','LOCALAPPDATA','HOME','LANG','DISPLAY','XDG_RUNTIME_DIR']
    .filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
  const browser=await chromium.launch({
    ...(process.env.SETOFEYES_BROWSER_PATH?{executablePath:process.env.SETOFEYES_BROWSER_PATH}:
      {channel:process.env.SCREEN_BROWSER||'chrome'}),
    headless:true,chromiumSandbox:true,env,
    args:['--disable-background-networking','--disable-extensions','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND'],
  }).catch(()=>{throw Error('Install Chrome, set SCREEN_BROWSER=msedge, or set SETOFEYES_BROWSER_PATH to a Chromium executable.')})
  const rows=[]
  try {
    const context=await browser.newContext({offline:true,serviceWorkers:'block',acceptDownloads:false})
    await context.route('**/*',route=>{
      const url=new URL(route.request().url())
      if (url.origin!==origin || route.request().method()!=='GET') return route.abort()
      if (url.pathname==='/') return route.fulfill({contentType:'text/html',body:'<!doctype html><body><script type="module" src="/lab.js"></script>'})
      if (files.has(url.pathname)) return route.fulfill({contentType:'text/javascript',body:files.get(url.pathname)})
      return route.abort()
    })
    await context.routeWebSocket('**/*',ws=>ws.close())
    const page=await context.newPage()
    if (ai) await page.exposeFunction('requestInference',ai.ask)
    await page.goto(origin+'/',{waitUntil:'domcontentloaded'})
    for(const id of ids) {
      const {js,data,instructions,limit,expected}=get(id)
      ai?.beginRound()
      const value=await page.evaluate(p=>window.trial(p),{js,data,instructions,limit,source,calls:ai?.calls})
      if (ai?.failure) throw Error(ai.failure+' Check OpenRouter activity for charges.')
      rows.push({id,expected,...value})
    }
    return rows
  } finally {await browser.close()}
}

export async function lab(game,available,get,code) {
  const files=await assets()
  const server=createServer((req,res)=>{
    const host='127.0.0.1:'+server.address().port
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('X-Content-Type-Options','nosniff')
    if (req.method!=='GET'||req.headers.host!==host||req.headers.origin && req.headers.origin!=='http://'+host) {
      res.writeHead(403);return res.end()
    }
    const send=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value))}
    try {
      if (req.url==='/') {
        res.setHeader('Content-Type','text/html; charset=utf-8')
        return res.end(readFileSync(runtime('lab.html')))
      }
      if (files.has(req.url)) {
        res.setHeader('Content-Type','text/javascript')
        return res.end(files.get(req.url))
      }
      if (req.url==='/status') {
        const ids=available()
        return send({title:game.title,version:game.version,ids,revision:hash(code()+ids.join())})
      }
      const match=req.url.match(/^\/sample\/([a-f0-9]{16})$/)
      if (match) {
        const path='.setofeyes/'+match[1]+'.replay.json'
        const replay=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):undefined
        return send({...get(match[1]),source:code(),replay})
      }
      res.writeHead(404);res.end()
    } catch (e) {res.statusCode=400;send({error:e.message})}
  })
  await new Promise((resolve,reject)=>server.once('error',reject).listen(Number(process.env.PORT??5179),'127.0.0.1',resolve))
  console.log('Solver preview    http://127.0.0.1:'+server.address().port+'/')
}

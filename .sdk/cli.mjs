#!/usr/bin/env node
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { bundle, hash, runtime, validate } from './build.mjs'
import { preview } from './preview.mjs'

const config = JSON.parse(readFileSync(runtime('site.json'),'utf8'))
const site = process.env.SETOFEYES_SITE || config.site
const project = process.env.SETOFEYES_PROJECT || config.project
const dir = process.env.SETOFEYES_HOME || join(homedir(), '.setofeyes')
const path = join(dir,hash(project || site) + '.token')
const proof = path+'.solver'
if (project && !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(project)) throw Error('Invalid Supabase URL.')
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}$/.test(site) && !(project && /^https:\/\/[a-z0-9.-]+$/.test(site)))
  throw Error('Invalid creator site.')
async function post(route, body, token, polling=false) {
  const endpoint = route==='solver' ? project+'/functions/v1/solver' :
    project ? project + '/functions/v1/creator?op=' + route : site + '/api/creator/' + route
  const response = await fetch(endpoint, {
    method:'POST', redirect:'error', signal: AbortSignal.timeout(15000),
    headers:{ 'Content-Type':'application/json', ...(token && { Authorization:'Bearer '+token }) },
    body:JSON.stringify(body),
  }).catch(() => { throw Error('Cannot reach ' + endpoint + '. Check the registry and try again.') })
  if (polling && response.status === 401) return { waiting:true }
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error('No creator registry at ' + site)
  const result = await response.json()
  if (route==='solver' && response.status===401) throw Error('CLI connection expired. Run npx setofeyes logout, then npx setofeyes login.')
  if (!response.ok || result.error) throw Error(result.error || result.message || 'Registry request failed.')
  return result
}
function credential() {
  if (!existsSync(path)) throw Error('Run npx setofeyes login first.')
  return readFileSync(path,'utf8')
}
async function login() {
  if (existsSync(path)) {
    if (process.argv.includes('--if-needed')) return main('whoami')
    throw Error('Already linked. Run whoami or logout first.')
  }
  // Old creator-only tokens cannot authorize solver operations. A new link
  // stores just one digest remotely, with a separate proof for solver use.
  const nonce = randomBytes(32).toString('hex')
  const secret = project ? hash('setofeyes-sdk-v2:'+nonce) : nonce
  const code = project ? hash(secret) : (await post('start',{digest:hash(secret)})).code
  console.log('Open this link in your browser and confirm the matching code ' + code.slice(0,10).toUpperCase() + ':\n' + site + '/create/connect#' + code)
  for (let i=0; i<(project ? 75 : 150); i++) {
    await wait(project ? 4000 : 2000)
    const result = project ? await post('me',{},secret,true) : await post('poll',{},secret)
    if (project && result.name) result.token = secret
    if (!result.token) continue
    mkdirSync(dir,{ recursive:true, mode:0o700 })
    writeFileSync(path,result.token,{ flag:'wx', mode:0o600 })
    if (project) writeFileSync(proof,nonce,{mode:0o600})
    console.log('Connected to ' + (project ? '' : 'local profile ') + '@' + result.name)
    return
  }
  throw Error('Code expired. Run login again.')
}
async function solverRequest(body) {
  if (!project) throw Error('Hosted samples require an SDK downloaded from the connected site. Use solve starter offline.')
  const token=credential()
  if (!existsSync(proof) || hash('setofeyes-sdk-v2:'+readFileSync(proof,'utf8'))!==token)
    throw Error('Creator-only login. Run npx setofeyes logout, then npx setofeyes login to connect both roles.')
  return post('solver',body,'sdk_'+readFileSync(proof,'utf8'))
}
async function main(command) {
  if (['create','solve','install'].includes(command)) {
    if (!process.argv[3]) throw Error('Choose a name. Example: npx setofeyes solve starter')
    return import('./bootstrap.mjs')
  }
  if (command==='models') {
    const {models}=await import('./solver-ai.mjs')
    return models()
  }
  if (['list','results'].includes(command)) {
    const list=await solverRequest({op:'list'})
    if (command==='list') return console.log(list.games.map(g=>g.id+'  '+g.title+' v'+g.version).join('\n')||'No eligible games. Try npx setofeyes solve starter.')
    return console.log(JSON.stringify(list.jobs,null,2))
  }
  if (['dev','preview','test','validate','submit','publish','samples','verify'].includes(command)) {
    if (!existsSync('setofeyes.json')) throw Error('Run this command inside a creator or solver project.')
    const meta=JSON.parse(readFileSync('setofeyes.json','utf8'))
    if (meta.type==='solver') {
      const {solverCLI}=await import('./solver-cli.mjs')
      return solverCLI(command,meta.target,process.argv.slice(3),solverRequest,site)
    }
    if (command==='test') command='validate'
    if (command==='submit') command='publish'
  }
  switch (command) {
    case 'login': return login()
    case 'logout':
      if (existsSync(path)) {
        try { await post('logout',{},credential()) }
        catch (e) { console.warn('Could not revoke remotely. ' + e.message) }
        unlinkSync(path)
      }
      if (existsSync(proof)) unlinkSync(proof)
      return console.log('Local CLI credential removed.')
    case 'whoami': {
      const user=await post('me',{},credential())
      const balance=Number.isInteger(user.balance) ? ' · '+user.balance+' XP available' : ''
      return console.log('@' + user.name + balance + ' · ' + site)
    }
    case 'preview':
    case 'dev': return preview(Number(process.env.PORT ?? 5179))
    case 'validate':
    case 'publish': {
      const files = await bundle()
      await validate(files)
      console.log(files.meta.title + ' v' + files.meta.version + ' passed generation and verification checks across 8 rounds.')
      console.log(files.meta.thumbnail ? 'Custom leaderboard thumbnail included (96 × 96).' : 'Using a generated leaderboard icon. Add thumbnail.png next to setofeyes.json to customize it.')
      if (command === 'validate') return
      const result = await post('publish',files,credential())
      if (result.checksum && result.checksum !== hash(JSON.stringify(files))) throw Error('Upload checksum mismatch. Check My CAPTCHAs before retrying.')
      if (result.checksum) console.log('SHA-256 verified · ' + result.checksum.slice(0,12))
      console.log('Saved under @' + result.name + ' · ' + files.meta.id + '\nPrivate version. View it at ' + site + (project ? '/me' : '/create#versions'))
      if (project) console.log(result.chargedXP ? result.chargedXP+' XP spent.' :
        'Free upload. Start screening in My CAPTCHAs for '+(result.screenXP??100)+' XP when ready.')
      return
    }
    default:
      console.log('SetOfEyes · create <name> | solve <starter or version> [folder] | list | dev | test | login | whoami | submit | logout\nSolvers · samples [count] | verify | results | models')
      if (project) console.log('Practice and uploads are free. Standard fees are 100 XP per screen and 50 XP per official evaluation. Account exemptions apply.')
      if (command && !['help','--help','-h'].includes(command)) process.exitCode = 1
  }
}
main(process.argv[2]).catch(e => { console.error(e.message); process.exitCode = 1 })

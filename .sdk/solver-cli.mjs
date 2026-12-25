import {randomUUID} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,readdirSync,mkdirSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {build} from 'esbuild'
import {hash,runtime} from './build.mjs'
import {lab,execute} from './solver-lab.mjs'
import {solverOptions,prepareAI} from './solver-ai.mjs'
import {money} from './openrouter.mjs'

const read=file=>readFileSync(file,'utf8')
const json=file=>JSON.parse(read(file))
const write=(path,data)=>writeFileSync(path,JSON.stringify(data)+'\n',{flag:'wx'})
const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
const root='.setofeyes'
const pin=join(root,'version.json')
const folder=join(root,'samples')

function code() {
  const source=read('solver.js')
  if (!source.trim() || Buffer.byteLength(source)>65536) throw Error('Use 1–65,536 bytes of JavaScript in solver.js.')
  return source
}
async function resolveGame(target,request) {
  if (target==='starter') return {id:'starter',title:'Count the dots',version:'demo'}
  if (existsSync(pin)) {
    const game=json(pin)
    if (game.target!==target) throw Error('This folder is pinned to another challenge. Create a new project.')
    return game
  }
  const {games}=await request({op:'list'})
  const choices=games.filter(g=>g.id===target || slug(g.title)===target)
  if (choices.length!==1) throw Error('Choose one eligible version by ID. Run npx setofeyes list.')
  const {id,title,version}=choices[0]
  const game={target,id,title,version}
  write(pin,game)
  return game
}
function cache(game,sample,expected) {
  const {js,data,instructions='',limit}=sample
  if (typeof js!=='string'||!js||data===undefined||typeof instructions!=='string'||
      !Number.isInteger(limit)||limit<1||limit>300000) throw Error('Invalid sample.')
  const digest=hash(js)
  const path=join(root,digest+'.txt')
  if (!existsSync(path)) writeFileSync(path,js,{flag:'wx'})
  const row={version:game.id,digest,data,instructions,limit,expected}
  const id=hash(JSON.stringify(row)).slice(0,16)
  const file=join(folder,id+'.json')
  if (!existsSync(file)) write(file,row)
  return id
}
function load(game,id) {
  if (!/^[a-f0-9]{16}$/.test(id)) throw Error('Unknown sample.')
  const row=json(join(folder,id+'.json'))
  if (row.version!==game.id || !/^[a-f0-9]{64}$/.test(row.digest)) throw Error('Wrong sample version.')
  const js=read(join(root,row.digest+'.txt'))
  if (hash(js)!==row.digest) throw Error('Cached player checksum mismatch.')
  const expected=json('expected.json')
  return {...row,js,id,expected:Object.hasOwn(expected,id)?expected[id]:row.expected}
}
function available() {
  return readdirSync(folder).filter(f=>/^[a-f0-9]{16}\.json$/.test(f)).sort().map(f=>f.slice(0,16))
}
async function demos(game) {
  const contents=read(runtime('player.jsx')).replace('./client/Challenge.jsx','./demo.jsx').replace('./.sdk/game.mjs','./game.mjs')
  const built=await build({stdin:{contents,loader:'jsx',resolveDir:runtime('.')},bundle:true,write:false,format:'iife',target:'es2020'})
  for (let n=2;n<=7;n++) {
    const dots=Array.from({length:n},(_,i)=>({x:320+(i-(n-1)/2)*80,y:56+(i*41+n*21)%145}))
    cache(game,{js:built.outputFiles[0].text,data:{dots},instructions:'Count the dots. Click the matching number or press its key.',limit:30000},n)
  }
}
async function submit(game,options,source,request,site) {
  if (game.id==='starter') throw Error('The offline starter is practice only.')
  if (!options.confirm && (!options.ai || options.ai.confirmed))
    throw Error('Official evaluations normally cost 50 XP. Account exemptions apply. First cracks and top runs show your username, passes and inference cost publicly. Add --confirm to submit.')
  let player,ai
  if (options.ai) {
    const info=await request({op:'list'})
    player=info.player
    if (!player) throw Error('This site needs the latest solver service for OpenRouter submissions.')
    const choice=info.games.find(entry=>entry.id===game.id)
    if (!choice || (choice.own && !choice.canSubmit)) throw Error('This version is unavailable for official evaluation by your account.')
    console.error('Official evaluation · '+info.fee+' XP')
    ai=await prepareAI(options.ai,100,true)
  }
  if (!options.confirm) throw Error('Add --confirm to authorize an official evaluation.')
  // Keep retries idempotent across lost responses, including older code-only submissions.
  const base=game.id+'|'+hash(source)
  const key=ai ? hash(base+'|'+JSON.stringify([player,options.ai.model,ai.calls,options.ai.budget])) : hash(base)
  const path=join(root,'pending-'+key+'.json')
  if (!existsSync(path)) write(path,{request:randomUUID()})
  const job={op:'submit',version:game.id,request:json(path).request,source}
  if (ai) Object.assign(job,await ai.authorize(player,job))
  const result=await request(job)
  unlinkSync(path)
  console.log('Submission '+result.id+' · '+result.balance+' XP left. Check npm run results or '+site+'/solver/evaluations.')
}

async function runSamples(ids,get,source,ai) {
  try {
    const rows=await execute(ids,get,source,ai)
    if (ai) {
      for (const row of rows) {
        if (row.result) writeFileSync(join(root,row.id+'.replay.json'),JSON.stringify(row.result))
      }
    }
    return rows
  } finally {
    if (ai) console.error('OpenRouter reported spend · '+money(ai.spent))
  }
}

export async function solverCLI(command,target,args,request,site) {
  mkdirSync(folder,{recursive:true})
  const local=target==='starter'
  if (!local && !existsSync(pin) && !['samples','verify','submit'].includes(command))
    throw Error('No cached samples. Run npx setofeyes login, then npm run samples -- 5.')
  const game=await resolveGame(target,request)
  if (command==='submit') return submit(game,solverOptions(command,args),code(),request,site)
  if (local && !available().length) await demos(game)
  if (command==='samples') {
    if (!local) {
      const count=Number(args[0]??1)
      if (!Number.isInteger(count)||count<1||count>60) throw Error('Choose 1–60 fresh samples.')
      for(let i=0;i<count;i++) cache(game,await request({op:'sample',version:game.id}))
    }
    console.log(available().length+' distinct cached samples · '+game.title+' '+game.version)
    return
  }
  if (command==='verify') {
    if (local) throw Error('Starter answers are checked offline by npm test.')
    const source=code()
    const ai=await prepareAI(solverOptions(command,args).ai,1)
    const sample=await request({op:'sample',version:game.id})
    const id=cache(game,sample)
    const [row]=await runSamples([id],sid=>load(game,sid),source,ai)
    if (!row.result) throw Error(row.error||'No answer submitted.')
    const {correct}=await request({op:'practice',version:game.id,ticket:sample.ticket,result:row.result})
    const file=join(root,'checks.json')
    const checks=existsSync(file)?json(file):{}
    checks[hash(id+JSON.stringify(row.result))]=correct
    writeFileSync(file,JSON.stringify(checks))
    console.log(JSON.stringify({id,correct,time:row.result.time,answer:row.result.answer}))
    if (!correct) process.exitCode=1
    return
  }
  const ids=available()
  if (!ids.length) throw Error('Download samples first. Run npm run samples -- 5.')
  const get=id=>load(game,id)
  if (['dev','preview'].includes(command)) return lab(game,available,get,code)
  if (!['test','validate'].includes(command)) throw Error('Use dev, test, samples, verify or submit.')
  const {focus,trace,ai:settings}=solverOptions(command,args)
  const selected=focus?ids.filter(id=>id.startsWith(focus)):ids
  if (!selected.length||focus&&selected.length!==1) throw Error('Choose one cached sample by ID or unique prefix.')
  const checks=existsSync(join(root,'checks.json'))?json(join(root,'checks.json')):{}
  const source=code()
  const ai=await prepareAI(settings,selected.length)
  const rows=await runSamples(selected,get,source,ai)
  let failures=0
  for(const row of rows) {
    const {id,result,error,logs,expected}=row
    const verified=result && checks[hash(id+JSON.stringify(result))]
    const matched=result && expected!==undefined ? JSON.stringify(result.answer)===JSON.stringify(expected) : undefined
    const status=error?'error':verified===true?'verified':verified===false?'incorrect':
      matched===true?'match':matched===false?'mismatch':'ungraded'
    if (error || verified===false || verified===undefined && matched===false) failures++
    const output={id,status,time:row.time,answer:result?.answer,expected,error,logs}
    if (trace) output.history=result?.history
    console.log(JSON.stringify(output))
  }
  console.error(rows.length+(ai?' AI':' offline')+' runs · '+failures+' errors or mismatches · no XP spent')
  if (failures) process.exitCode=1
}

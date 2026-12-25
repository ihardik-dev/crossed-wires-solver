import {createServer} from 'node:http'
import {once} from 'node:events'
import {parseArgs} from 'node:util'
import {authorization, exchange, loadModels, estimate, infer, money} from './openrouter.mjs'
import {judgeKey} from './judgeKey.mjs'
import {seal} from './seal.mjs'

export function solverOptions(command,args) {
  const options={
    model:{type:'string'}, budget:{type:'string'}, calls:{type:'string'},
    connect:{type:'boolean'}, 'confirm-ai':{type:'boolean'},
  }
  if (command==='submit') options.confirm={type:'boolean'}
  const testing=command==='test'||command==='validate'
  if (testing) options.trace={type:'boolean'}
  const {values,positionals}=parseArgs({args,options,allowPositionals:testing})
  if (positionals.length>1) throw Error('Choose one cached sample ID or prefix.')
  const result={focus:positionals[0],trace:values.trace,confirm:values.confirm}
  if (values.model===undefined && values.calls===undefined && values.budget===undefined &&
      !values.connect && !values['confirm-ai']) return result
  if (!values.model || !/^[-\w./:]{1,180}$/.test(values.model)) throw Error('Choose --model ID from npm run models.')
  const budget=Number(values.budget)
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(values.budget) || budget<.01 || budget>10)
    throw Error('Set --budget in USD for the whole run, from 0.01 to 10.00.')
  const calls=Number(values.calls??1)
  if (![1,2,3,5,10].includes(calls)) throw Error('Use --calls 1, 2, 3, 5 or 10 per round.')
  return {...result,ai:{model:values.model,calls,budget,connect:values.connect,confirmed:values['confirm-ai']}}
}

export async function models() {
  const catalog=await loadModels(AbortSignal.timeout(15000))
  for (const model of catalog) console.log(model.id+'  '+money(estimate(model))+' / call (estimated)')
}

// Loopback PKCE keeps the provider key in this process for a single command.
async function connect() {
  const server=createServer()
  server.listen(0,'127.0.0.1')
  try {
    await once(server,'listening')
    const host='127.0.0.1:'+server.address().port
    const session=await authorization('http://'+host)
    const signal=AbortSignal.timeout(300000)
    const reply=await new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(Error('OpenRouter connection expired.')),{once:true})
      server.on('request',(req,res)=>{
        let url
        try { url=new URL(req.url,'http://'+host) }
        catch { return res.writeHead(400).end('Invalid callback.') }
        res.setHeader('Cache-Control','no-store')
        res.setHeader('Referrer-Policy','no-referrer')
        if (req.method!=='GET'||req.headers.host!==host||url.host!==host||
            url.pathname!=='/openrouter.html'||url.searchParams.get('state')!==session.state) {
          res.writeHead(400).end('Invalid callback.')
          return
        }
        res.setHeader('Content-Type','text/plain')
        res.end('Return to your SetOfEyes terminal to check the connection. You can close this tab.')
        resolve({state:session.state,code:url.searchParams.get('code')})
      })
      console.error('Open this URL to authorize OpenRouter for this command:\n'+session.url.href)
    })
    return await exchange(session,reply,AbortSignal.timeout(20000))
  } finally {
    server.close()
    server.closeAllConnections()
  }
}

export async function prepareAI(settings,rounds,official=false) {
  if (!settings) return
  const {model:id,calls,budget,confirmed}=settings
  const catalog=await loadModels(AbortSignal.timeout(15000))
  const model=catalog.find(entry=>entry.id===id)
  if (!model) throw Error('Unknown or incompatible vision model. Run npm run models.')
  const projected=estimate(model)*calls*rounds
  console.error(id+' · '+rounds+' rounds · up to '+calls+' calls each · estimated '+money(projected)+' at one frame per call · '+money(budget)+' total budget.')
  console.error('Your prompts and frames go to OpenRouter. A request can exceed the estimate.'+
    (official?' The judge uses your encrypted key for this job. Provider and budget failures cost XP.':''))
  if (estimate(model,1,true)>budget) throw Error('Budget too small for one request. Adjust the budget or choose another model.')
  if (projected>budget) console.error('The full estimate exceeds this budget. The run may stop early.')
  if (!confirmed) throw Error('Review the estimate. Add --confirm-ai to authorize OpenRouter spending.'+
    (official?' Official submissions also require --confirm for XP.':''))
  const key=settings.connect ? await connect() : process.env.OPENROUTER_API_KEY
  if (!key || /\s/.test(key) || Buffer.byteLength(key)>318) throw Error('Set OPENROUTER_API_KEY in your environment or add --connect.')
  let spent=0
  let failure
  let used=0
  return {
    calls,
    get spent(){return spent},
    get failure(){return failure},
    beginRound(){used=0},
    async ask({prompt,frames}) {
      if (failure) return {error:failure}
      try {
        if (++used>calls || typeof prompt!=='string' || !prompt.trim() || Buffer.byteLength(prompt)>2048 ||
            !Array.isArray(frames) || !frames.length || frames.length>4 ||
            frames.some(frame=>typeof frame!=='string'||frame.length>2600000||!/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(frame)))
          throw Error('Invalid model request.')
        if (spent+estimate(model,frames.length,true)>budget) throw Error('Budget guard stopped the next request.')
        const reply=await infer({model,key,prompt,frames,signal:AbortSignal.timeout(40000)})
        spent+=reply.cost
        if (spent>budget) throw Error('Reported spend exceeded the budget.')
        if (!reply.text) throw Error('OpenRouter returned an empty reply.')
        return {text:reply.text}
      } catch (error) {
        failure=error.message
        return {error:failure}
      }
    },
    async authorize(player,job) {
      const params={model:id,calls,budget}
      const sealed=await seal(judgeKey,key,player,{...job,...params})
      return {...params,sealed}
    },
  }
}

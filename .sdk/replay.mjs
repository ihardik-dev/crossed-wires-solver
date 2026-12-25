import { createController, maxEvents, tickMs } from './controller.mjs'
import { bindInput } from './game.mjs'
import { openPlayer } from './renderer.mjs'

// The trace is the consumed, normalized input, including partial final batches.
// Explicit calls preserve the order of each position, key and text event.
export function inputCall(event) {
  const {type,x,y,button,key,text}=event
  const call=(name,...args)=>'challenge.'+name+'('+args.map(a=>JSON.stringify(a)).join(', ')+')'
  switch (type) {
    case 'pointermove': return call('move',x,y)
    case 'pointerdown': return call('down',button)
    case 'pointerup': return call('up',button)
    case 'keydown': return call('keyDown',key)
    case 'keyup': return call('keyUp',key)
    case 'text': return call('type',text)
    case 'scroll': return call('scroll',x,y)
    case 'cancel': return call('cancel')
    default: throw Error('Unsupported input.')
  }
}

export function timeline({time,history}) {
  const batches=new Map()
  for (const event of history) {
    if (!batches.has(event.time)) batches.set(event.time,[])
    batches.get(event.time).push(event)
  }
  const times=[...batches.keys()]
  function source() {
    const lines=['// Recorded inputs for this sample only. Times are milliseconds.',
      'function solve(challenge) {','  switch (challenge.time) {']
    const observations=times.map(t=>t-tickMs)
    if (observations[0]!==0) observations.unshift(0)
    for (const [index,at] of observations.entries()) {
      lines.push('    case '+at+':')
      for (const event of batches.get(at+tickMs)??[]) lines.push('      '+inputCall(event))
      const delay=(observations[index+1]??time)-at
      if (delay>tickMs) lines.push('      challenge.wait('+delay+')')
      lines.push('      return')
    }
    return [...lines,'  }','}'].join('\n')
  }
  return {times,batches,source}
}

// A player can stop before submission. Keep only inputs already applied to
// a displayed frame, never pending actions or a synthetic answer.
export function manualTrace() {
  const result={status:'gave-up',time:0,history:[]}
  return {result,observe({time,input}){
    result.time=time
    result.history.push(...input.events)
  }}
}

// One message in flight. The sandbox gets only the public round and input batches.
function sandbox(canvas,round,signal,observe) {
  let pending, timer
  const ctx=canvas.getContext('2d')
  const player=openPlayer(round.js,({data})=>{
    if (data.type==='ready') {
      canvas.width=data.viewport.width
      canvas.height=data.viewport.height
      player.postMessage({type:'round',data:round.data,instructions:round.instructions,limit:round.limit})
      return
    }
    clearTimeout(timer)
    if (data.type==='observe') {
      const {pixels,width,height}=data.observation
      if (width!==canvas.width || height!==canvas.height || pixels?.byteLength!==width*height*4) return fail()
      ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels),width,height),0,0)
      observe?.(data.observation)
      pending.resolve(null)
    } else if (data.type==='answer') pending.resolve(data)
    else fail()
  },fail)
  function fail() { pending?.reject(Error('Could not render the practice round.')) }
  function stop() {
    clearTimeout(timer)
    player.terminate()
    pending?.reject(new DOMException('Stopped','AbortError'))
    signal.removeEventListener('abort',stop)
  }
  signal.addEventListener('abort',stop,{once:true})
  function step(actions) {
    return new Promise((resolve,reject)=>{
      pending={resolve,reject}
      timer=setTimeout(fail,10000)
      if (actions) player.postMessage({type:'actions',packet:{actions,wait:tickMs}})
    })
  }
  return {step,stop}
}

export async function playSample(canvas,round,signal,observe) {
  signal.throwIfAborted()
  const player=sandbox(canvas,round,signal,observe)
  let detach, overflow=false, pending=[]
  try {
    await player.step()
    signal.throwIfAborted()
    canvas.focus({preventScroll:true})
    detach=bindInput(canvas,event=>{
      if (pending.length>=maxEvents) overflow=true
      else pending.push(event)
    })
    const start=performance.now()
    for (let time=tickMs;time<round.limit+tickMs;time+=tickMs) {
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,start+time-performance.now())))
      signal.throwIfAborted()
      if (overflow) throw Error('Too many actions in one update.')
      const batch=pending
      pending=[]
      const result=await player.step(batch)
      if (result) return result
    }
    throw Error('Missing final frame.')
  } finally { detach?.();player.stop() }
}

// Rebuild earlier ticks from the same public round. Keep one live frame instead
// of caching thousands of full-size images. Never run solver code during replay.
export function replayPlayer(canvas,round,signal) {
  const remote=round.js?sandbox(canvas,round,signal):null
  let controller,dispose
  async function open() {
    if (remote) await remote.step()
    else {
      canvas.width=round.width
      canvas.height=round.height
    }
    controller=createController({width:canvas.width,height:canvas.height,duration:round.duration??round.limit,
      instructions:round.instructions,data:round.data})
    if (!remote) {
      const {game}=controller
      dispose=round.setup({challenge:game,game,ctx:canvas.getContext('2d'),data:structuredClone(round.data),submit:game.submit})
    }
  }
  async function step(actions) {
    const result=remote?await remote.step(actions):null
    controller.step(actions)
    if (remote) return result
    const {game,answer}=controller
    if(game.status!=='running')return {status:game.status,answer,time:game.time,history:game.history}
  }
  return {open,step,get game(){return controller.game},stop(){remote?.stop();if(typeof dispose==='function')dispose()}}
}

import { ArrayBufferTarget, Muxer } from 'webm-muxer'
import { tickMs, maxEvents, normalize } from './controller.mjs'

import { openPlayer } from './renderer.mjs'

// This trusted page is served from memory in a fresh browser context. It has
// only the public half of one round. The player never receives the solver.
export const runRound = ({ js, instructions, limit, data, source, capture, probe, calls=0 },
  {ask,makeWorker,display,signal}={}) => new Promise(resolve => {
  let width, height, worker, time = 0, next = 0, waiting = false
  const frames = [], logs = [], inputs = []
  const applied = source && !probe ? [] : null
  let openingHash, stopped=false, pending, aiFailure, current, pacing, lastTick
  const saved=[]
  const ai={status:'idle',text:'',calls:0,remaining:calls}
  function inference(packet) {
    if (!calls || (!packet.capture && packet.ask===undefined)) return
    if (saved.length>=4 || (saved.length===3 && packet.ask===undefined)) throw Error()
    const picture=document.createElement('canvas')
    picture.width=width
    picture.height=height
    picture.getContext('2d').putImageData(current,0,0)
    const image=picture.toDataURL('image/png')
    saved.push(image.length<1200000?image:picture.toDataURL('image/jpeg',.8))
    if (packet.ask===undefined) return
    if (!ask || !ai.remaining || ai.status==='pending' || typeof packet.ask!=='string' ||
        !packet.ask.trim() || new TextEncoder().encode(packet.ask).length>2048) throw Error()
    ai.status='pending'
    ai.text=''
    ai.calls++
    ai.remaining--
    lastTick=performance.now()
    pending=ask({prompt:packet.ask,frames:saved.splice(0)}).then(result=>{
      if (!result?.text) aiFailure=result?.error || 'provider'
      else { ai.text=result.text; ai.status='ready' }
    }).catch(()=>{aiFailure='provider'})
  }
  let clipped=0, firstClipped
  let video, encoder, muxer, encodingError, steps=0
  const times = new Set(capture?.times ?? [0])
  const end = capture?.end ?? Math.max(...times)
  function snapshot(o) {
    const bitmap = new OffscreenCanvas(width,height)
    bitmap.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(o.pixels),width,height),0,0)
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
    if (capture?.video) {
      if (!encoder && typeof VideoEncoder !== 'undefined') {
        try {
          muxer = new Muxer({target:new ArrayBufferTarget(),video:{
            codec:'V_VP8',width:canvas.width,height:canvas.height,frameRate:10,
          }})
          encoder=new VideoEncoder({
            output:(chunk,meta)=>muxer.addVideoChunk(chunk,meta),
            error:()=>{encodingError=true},
          })
          encoder.configure({codec:'vp8',width:canvas.width,height:canvas.height,bitrate:500000,framerate:10})
        } catch { encodingError=true }
      }
      if (encoder && !encodingError) {
        const frame=new VideoFrame(canvas,{timestamp:(time-capture.start)*1000,duration:100000})
        try { encoder.encode(frame,{keyFrame:time===capture.start}) }
        catch { encodingError=true }
        finally { frame.close() }
      }
      if ((time-capture.start)%500!==0) return
    }
    let image=canvas.toDataURL('image/png')
    if (image.length>160000) image=canvas.toDataURL('image/jpeg',0.85)
    frames.push({time,image})
  }
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const finish = async result => {
    if(stopped) return
    stopped=true
    clearTimeout(pacing)
    worker?.terminate()
    frame.terminate()
    if (encoder && !encodingError) {
      try {
        await encoder.flush()
        muxer.finalize()
        const bytes=new Uint8Array(muxer.target.buffer)
        let binary=''
        for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
        if (bytes.length && bytes.length<=400000) video='data:video/webm;base64,'+btoa(binary)
      } catch { /* Timestamped stills remain available without WebCodecs. */ }
    }
    if (pending) await pending
    if (aiFailure) result={failure:aiFailure}
    resolve({width,height,openingHash,time,steps,logs,inputs,frames,video,clipped,firstClipped,...(applied && result.feedback ? {history:applied} : {}),...result})
  }
  function advance(batch) {
    if (stopped) return
    if (aiFailure) return finish({failure:aiFailure})
    if (!Array.isArray(batch) || batch.length > maxEvents) throw Error()
    const actions = batch.map(event=>normalize(event,width,height))
    batch.forEach((event,i)=>{
      if (event.type==='pointermove' && (event.x<0 || event.y<0 || event.x>=width || event.y>=height)) {
        clipped++
        firstClipped ??= {time:time+tickMs,x:event.x,y:event.y,actualX:actions[i].x,actualY:actions[i].y}
      }
    })
    for (const action of actions) if (inputs.length<32) inputs.push({...action,time:time+tickMs})
    time += tickMs
    const step=()=>{if (!stopped) frame.postMessage({type:'actions',packet:{actions,wait:tickMs}})}
    if (ai.status==='pending') {
      lastTick+=tickMs
      pacing=setTimeout(step,Math.max(0,lastTick-performance.now()))
    } else step()
  }
  if (source) {
    worker = makeWorker ? makeWorker() : new Worker('/solver.js',{type:'module'})
    worker.onerror = () => finish({failure:'worker'})
    worker.onmessage = ({data}) => {
      if ('opencvLoading' in data) return
      if (data.error) return finish({feedback:String(data.error).slice(0,180)})
      steps++
      for (const value of Array.isArray(data.logs) ? data.logs : []) {
        if (logs.length<8 && typeof value==='string') logs.push({time,value:value.slice(0,512)})
      }
      waiting = false
      next = time + Math.max(1,Math.ceil(data.wait/tickMs)) * tickMs
      try { inference(data); advance(data.actions) } catch { finish({feedback:'Invalid input batch.'}) }
    }
  }
  const frame=openPlayer(js,async ({data:message}) => {
    try {
      if (message.type==='ready' && !width) {
        ;({width,height}=message.viewport)
        if (![width,height].every(n=>Number.isInteger(n) && n>0 && n<=2048)) throw Error()
        const scale = Math.min(1,640/Math.max(width,height))
        canvas.width = Math.max(1,Math.round(width*scale))
        canvas.height = Math.max(1,Math.round(height*scale))
        frame.postMessage({type:'round',data,instructions,limit})
        return
      }
      if (!width || waiting) throw Error()
      if (message.type==='answer') {
        if (!worker) return finish({feedback:'Game ended before requested frame.'})
        if (message.status==='expired') return finish({feedback:'Time expired.',history:message.history})
        const {answer,history} = message
        if (message.time!==time || !Array.isArray(history) || history.length>30000 ||
            JSON.stringify(answer).length>65536 || JSON.stringify(history).length>4000000) throw Error()
        return finish({answer,history,time})
      }
      const o=message.observation
      if (message.type!=='observe' || o.width!==width || o.height!==height || o.time!==time ||
          !(o.pixels instanceof ArrayBuffer) || o.pixels.byteLength!==width*height*4) throw Error()
      if (applied && o.input?.events) applied.push(...o.input.events)
      if (!time) {
        const hash=await crypto.subtle.digest('SHA-256',o.pixels)
        openingHash=Array.from(new Uint8Array(hash)).join('.')
      }
      if (capture?.video ? time>=capture.start && time<=end && (time-capture.start)%100===0 : times.has(time)) snapshot(o)
      if (!worker && time>=end || probe && time>end) return finish({})
      if (display || (calls && time>=next)) {
        current=new ImageData(new Uint8ClampedArray(o.pixels.slice(0)),width,height)
        display?.(current)
      }
      if (worker && time>=next) {
        if (calls) o.ai={...ai}
        waiting=true
        worker.postMessage({source,observation:o},[o.pixels])
        source=undefined
      } else advance([])
    } catch { finish({failure:'render'}) }
  },()=>finish({failure:'render'}))
  signal?.addEventListener('abort',()=>finish({failure:'cancelled'}),{once:true})
})

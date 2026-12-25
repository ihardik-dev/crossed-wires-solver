import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core'
import variant from '@jitl/quickjs-singlefile-cjs-release-sync'
import { createController, normalize, tickMs, maxEvents } from './controller.mjs'

// All drawing goes one way. In particular, neither font metrics nor native
// rasterized pixels are returned to the game, even during local preview.
const methods = ('save restore reset clearRect fillRect strokeRect beginPath closePath moveTo lineTo '+
  'bezierCurveTo quadraticCurveTo arc arcTo ellipse rect roundRect fill stroke clip setLineDash '+
  'translate rotate scale transform setTransform resetTransform fillText strokeText').split(' ')
const defaults = {
  fillStyle:'#000000',strokeStyle:'#000000',globalAlpha:1,globalCompositeOperation:'source-over',
  lineWidth:1,lineCap:'butt',lineJoin:'miter',miterLimit:10,lineDashOffset:0,
  shadowBlur:0,shadowColor:'transparent',shadowOffsetX:0,shadowOffsetY:0,
  font:'10px sans-serif',textAlign:'start',textBaseline:'alphabetic',direction:'ltr',
  fontKerning:'auto',letterSpacing:'0px',wordSpacing:'0px',imageSmoothingEnabled:true,
}
const gradients = ['createLinearGradient','createRadialGradient','createConicGradient']

// Serialized into QuickJS. This function has no access to a host object.
function guest(methods, defaults, gradients) {
  globalThis.Date = undefined
  globalThis.Math.random = () => { throw Error('Use challenge.random()') }
  globalThis.structuredClone = value => JSON.parse(JSON.stringify(value))
  globalThis.queueMicrotask = callback => callback()
  globalThis.clearTimeout = () => {}
  let receive, reply, commands=[], nextGradient=0, images=[]
  const gradientIds=new WeakMap()
  function draw(...args) {
    if (commands.length>=30000) throw Error('Too many drawing commands')
    commands.push(args)
  }
  function createImageData(width,height) {
    if (![width,height].every(n=>Number.isInteger(n) && n>0 && n<=2048)) throw Error('Invalid image size')
    return {width,height,data:new Uint8ClampedArray(width*height*4)}
  }
  const canvas = {style:{},setAttribute(){},getContext:type=>type==='2d'?ctx:null,hostCaptures:true}
  const ctx = {
    canvas,createImageData,
    putImageData({data,width,height},...args) {
      const index=images.push(data.buffer)-1
      draw('pixels',index,width,height,...args)
    },
    // Older SDK wrappers transfer this field. The host takes the actual snapshot.
    getImageData() {
      const data = new Proxy({}, {get(_,key) {
        if (key==='buffer') return null
        throw Error('Native pixel readback is unavailable. Keep pixel data in createImageData().')
      }})
      return {data}
    },
  }
  let values={...defaults}, dash=[]
  const stack=[]
  for (const name of methods) ctx[name]=(...args)=>draw(name,...args)
  ctx.save=()=>{ stack.push([values,dash]); values={...values}; draw('save') }
  ctx.restore=()=>{ if(stack.length) [values,dash]=stack.pop(); draw('restore') }
  ctx.reset=()=>{ stack.length=0; values={...defaults}; dash=[]; draw('reset') }
  ctx.setLineDash=items=>{ dash=Array.from(items); draw('setLineDash',...dash) }
  ctx.getLineDash=()=>dash.slice()
  for (const name of gradients) ctx[name]=(...args)=>{
    const id=nextGradient++
    const gradient={addColorStop:(offset,color)=>draw('color',id,offset,color)}
    gradientIds.set(gradient,id)
    draw(name,id,...args)
    return gradient
  }
  for (const name of Object.keys(defaults)) Object.defineProperty(ctx,name,{
    get:()=>values[name],
    set(value) {
      values[name]=value
      if (gradientIds.has(value)) draw('gradient',name,gradientIds.get(value))
      else draw('set',name,value)
    },
  })
  const parent = globalThis.parent = {postMessage(message) {
    if (reply) throw Error('Duplicate frame')
    reply=message.type==='observe'?{type:'observe'}:message
  }}
  globalThis.window = {addEventListener(type,fn) { if(type==='message') receive=fn }}
  globalThis.document = {
    getElementById:()=>({style:{},append(){}}),
    createElement(tag) { if (tag!=='canvas') throw Error('Canvas only'); return canvas },
  }
  return packet=>{
    if (packet) receive({source:parent,data:JSON.parse(packet)})
    const json=JSON.stringify({reply,commands})
    if (json.length>5000000) throw Error('Frame too large')
    const output=[json,...images]
    reply=undefined
    commands=[]
    images=[]
    return output
  }
}

let vm, dispatch, deadline, ctx, controller, width, height, finished=false
const paints=new Map()
function paint(commands, output) {
  if (!Array.isArray(commands) || commands.length>30000) throw Error('Invalid drawing')
  let uploaded=0
  for (const command of commands) {
    if (!Array.isArray(command) || command.length>256 ||
        !command.every(v=>typeof v==='string' || typeof v==='boolean' || Number.isFinite(v))) throw Error('Invalid arguments')
    const [name,...args]=command
    const [key,value]=args
    if (name==='set' && Object.hasOwn(defaults,key)) {
      if (key==='shadowBlur' && (!Number.isFinite(value) || value>64)) throw Error('Shadow blur is limited to 64')
      ctx[key]=value
    }
    else if (name==='setLineDash') ctx.setLineDash(args)
    else if (methods.includes(name)) ctx[name](...args)
    else if (gradients.includes(name) && paints.size<4096) paints.set(key,ctx[name](...args.slice(1)))
    else if (name==='color') paints.get(key).addColorStop(...args.slice(1))
    else if (name==='gradient' && (key==='fillStyle' || key==='strokeStyle')) ctx[key]=paints.get(value)
    else if (name==='pixels') {
      const [index,w,h,...coords]=args
      if (!Number.isInteger(index) || index<0 || ![w,h].every(n=>Number.isInteger(n)&&n>0&&n<=2048)
          || (uploaded+=w*h)>4194304) throw Error('Invalid pixel upload')
      vm.getProp(output,index+1).consume(buffer=>vm.getArrayBuffer(buffer).consume(bytes=>{
        if (bytes.value.byteLength!==w*h*4) throw Error('Invalid pixel data')
        ctx.putImageData(new ImageData(new Uint8ClampedArray(bytes.value),w,h),...coords)
      }))
    } else throw Error('Unsupported canvas command')
  }
}
async function run(packet) {
  let input=''
  if (!vm) {
    if (packet.type!=='init' || typeof packet.js!=='string') throw Error()
    const module=await newQuickJSWASMModuleFromVariant(variant)
    vm=module.newContext()
    vm.runtime.setMemoryLimit(64*1024*1024)
    vm.runtime.setMaxStackSize(512*1024)
    deadline=performance.now()+1500
    vm.runtime.setInterruptHandler(()=>performance.now()>deadline)
    dispatch=vm.unwrapResult(vm.evalCode('('+guest.toString()+')(...'+JSON.stringify([methods,defaults,gradients])+')'))
    vm.unwrapResult(vm.evalCode(packet.js,'challenge.js')).dispose()
  } else if (!controller && packet.type==='round') {
    const {data,instructions,limit}=packet
    controller=createController({width,height,duration:limit,data,instructions})
    input=JSON.stringify({type:'round',data,instructions,limit,accelerated:true})
  } else {
    const batch=packet.packet?.actions
    if (packet.type!=='actions' || !Array.isArray(batch) || batch.length>maxEvents) throw Error()
    // Only forward the host's canonical inputs, including to older bundles
    // which have their own embedded controller and can see the inbound packet.
    controller.step(batch)
    const actions=controller.game.input.events.map(event=>normalize(event,width,height))
    input=JSON.stringify({type:'actions',packet:{actions,wait:tickMs}})
  }
  deadline=performance.now()+(packet.type==='actions'?300:1500)
  const arg=vm.newString(input)
  const output=arg.consume(handle=>vm.unwrapResult(vm.callFunction(dispatch,vm.undefined,handle)))
  try {
    const {reply,commands}=vm.getProp(output,0).consume(handle=>JSON.parse(vm.getString(handle)))
    if (reply?.type==='error') throw Error(String(reply.error || 'Challenge failed').slice(0,200))
    if (!ctx && reply?.type==='ready') {
      ;({width,height}=reply.viewport)
      if (![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=2048)) throw Error('Invalid viewport')
      ctx=new OffscreenCanvas(width,height).getContext('2d',{willReadFrequently:true})
      ctx.direction='ltr'
      return self.postMessage({type:'ready',viewport:{width,height}})
    }
    const {game}=controller
    const {time,remaining,instructions}=game
    if (reply?.type==='answer' && reply.time===time && time>0) {
      const {status,answer,history}=reply
      if (status==='expired' && game.status!=='expired') throw Error()
      if (status!=='expired' && (status!=='submitted' || answer===undefined || JSON.stringify(answer).length>65536)) throw Error()
      // Submission may stop the last batch partway through its events.
      const records=game.history
      if (!Array.isArray(history) || history.length<records.length-game.input.events.length ||
          JSON.stringify(history)!==JSON.stringify(records.slice(0,history.length))) throw Error('Invalid history')
      finished=true
      return self.postMessage({type:'answer',status,time,answer,history:records.slice(0,history.length)})
    }
    if (reply?.type!=='observe' || game.status!=='running') throw Error('Invalid frame')
    paint(commands,output)
    const pixels=ctx.getImageData(0,0,width,height).data.buffer
    self.postMessage({type:'observe',observation:{width,height,pixels,instructions,time,remaining,input:game.input,tickMs}},[pixels])
  } finally { output.dispose() }
}
self.onmessage=async ({data})=>{
  if (finished) return
  try { await run(data) }
  catch (error) {
    finished=true
    self.postMessage({type:'error',error:String(error?.message || 'Challenge failed').slice(0,200)})
  }
}

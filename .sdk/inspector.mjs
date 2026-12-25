import {tickMs} from './controller.mjs'
import {inputCall,replayPlayer,timeline} from './replay.mjs'

// Shared by Studio and both local previews. Only static markup goes into HTML.
const markup=`
<style>
/* Keep the canvas and transport anchored as the input list grows downward. */
.soe-trace{--top:clamp(3dvh,50dvh - 310px,16dvh);position:fixed;inset:var(--top) 0 auto;box-sizing:border-box;color:#ebeff8;background:#121a26;border:0;box-shadow:0 14px 24px -14px #0009;border-radius:2px;padding:18px;margin:0 auto;width:min(930px,95vw);max-height:calc(97dvh - var(--top));overflow:auto;scrollbar-gutter:stable;font:14px/1.5 system-ui}
.soe-trace::backdrop{background:#050914d9;backdrop-filter:blur(3px)}
.soe-trace *{box-sizing:border-box}
.soe-trace .row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.soe-trace .row b{font-size:18px;margin-right:auto}
.soe-trace .grid{display:grid;align-items:start;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:18px;margin:14px 0}
.soe-trace .grid>div{min-width:0}
.soe-trace .view{position:relative;background:#090f19;overflow:hidden;border:1px solid #30415b;border-radius:2px}
.soe-trace canvas{width:100%;display:block;border:none;border-radius:0;max-height:45dvh;object-fit:contain}
.soe-trace canvas+canvas{position:absolute;inset:0;height:100%;pointer-events:none}
.soe-trace button{cursor:pointer;background:#243349;border:0;color:#dce9ff;border-radius:2px;padding:8px 11px;font:600 12px system-ui}
.soe-trace button:hover:enabled{background:#30415c}
.soe-trace button:disabled{opacity:.4;cursor:default}
.soe-trace button[data-id=play]{background:#94bbff;color:#091522;min-width:66px}
.soe-trace button[data-id=play]:hover:enabled{background:#b3d1ff}
.soe-trace input[type=range]{width:100%;padding:0;margin:8px 0;accent-color:#90b9ff;height:20px;cursor:pointer}
.soe-trace .readout,.soe-trace pre{font:12px/1.65 monospace;white-space:pre-wrap;overflow-wrap:anywhere}
.soe-trace .readout{color:#b5c6dd;margin:8px 0}
.soe-trace [data-id=clock]{color:#85e2c9}
.soe-trace [data-id=status]{min-height:1.5em}
.soe-trace [data-id=state]{max-height:5em;overflow:auto}
.soe-trace pre{background:#0b121e;border-radius:2px;margin:6px 0 12px;padding:12px;color:#b9d5ff;max-height:31dvh;overflow:auto}
.soe-trace small{color:#b3c0d4;display:block;margin-top:8px}
.soe-trace [data-id=notice]{color:#88e6cc}
@media(max-width:700px){.soe-trace{--top:3dvh;padding:12px}.soe-trace .grid{grid-template-columns:minmax(0,1fr);gap:12px}.soe-trace canvas{max-height:28dvh}.soe-trace .row{gap:5px}.soe-trace button{padding:8px}.soe-trace .transport{display:grid;grid-template-columns:repeat(4,1fr)}.soe-trace button[data-id=play]{grid-column:span 2}.soe-trace .transport button:nth-last-child(-n+2){grid-column:span 2}.soe-trace pre{max-height:18dvh}}
</style>
<div class="row"><b>Input replay</b><button data-id="close">Close</button></div>
<div class="grid">
 <div>
  <div class="view"><canvas aria-label="Replayed challenge"></canvas><canvas aria-hidden="true"></canvas></div>
  <input type="range" min="0" value="0" step="1" aria-label="Replay tick" data-id="seek">
  <div class="row transport"><button data-id="play">Play</button><button data-id="back">−20 ms</button><button data-id="next">+20 ms</button>
  <button data-id="prevInput">← Input</button><button data-id="nextInput">Input →</button></div>
  <div data-id="clock" class="readout"></div>
  <div data-id="status" role="status"></div>
 </div>
 <div>
  <strong>Controller state</strong>
  <div data-id="state" class="readout"></div>
  <strong data-id="tick"></strong>
  <pre data-id="code" tabindex="0"></pre>
  <div class="row"><button data-id="copy">Copy solver</button><button data-id="save">Save .js</button></div>
  <small data-id="notice" role="status"></small>
  <small>Copies the entire run, including typed text. Use it on the same sample. Inputs take effect one tick after solve() queues them.</small>
 </div>
</div>`

export function inspectReplay(round,result,options={}) {
  const dialog=document.createElement('dialog')
  dialog.className='soe-trace'
  dialog.setAttribute('aria-label','Input replay')
  dialog.innerHTML=markup
  document.body.append(dialog)
  const el=id=>dialog.querySelector('[data-id='+id+']')
  if (options.heading) {
    dialog.querySelector('.row b').textContent=options.heading
    dialog.setAttribute('aria-label',options.heading)
    el('copy').parentElement.remove()
    el('notice').nextElementSibling.remove()
    el('notice').textContent=options.note ?? ''
    if (options.probe || options.preview) el('notice').style.color='#afc9eb'
    else if (result.status && result.status!=='correct') el('notice').style.color='#ffafa8'
  }
  const [canvas,overlay]=dialog.querySelectorAll('canvas')
  const {times,batches,source}=timeline(result)
  const end=result.time/tickMs
  const firstMove=result.history.find(e=>e.type==='pointermove')?.time
  const seek=el('seek')
  seek.max=end
  let target=0,player,playing=false,working=false,timer,closed=false,abort,finished,previous
  function pause() {
    clearTimeout(timer)
    playing=false
    el('play').textContent='Play'
  }
  function reset() {
    abort?.abort()
    player?.stop()
    player=null
    previous=finished=null
  }
  function render() {
    const {game}=player
    const {pointer,keyboard,scroll,events}=game.input
    const tick=game.frame
    seek.value=tick
    seek.setAttribute('aria-valuetext',game.time+' milliseconds')
    el('clock').textContent='Tick '+tick+' / '+end+'  ·  '+game.time+' ms  ·  '+events.length+(events.length===1?' input':' inputs')
    el('state').textContent='Pointer ('+pointer.x+', '+pointer.y+')  ·  '+(pointer.buttons.join(' + ')||'released')+
      '\nKeys '+(keyboard.keys.join(' + ')||'—')+'  ·  Wheel ('+scroll.x+', '+scroll.y+')'
    el('tick').textContent=tick?'Queued at '+(game.time-tickMs)+' ms':'Initial frame'
    el('code').textContent=events.map(inputCall).join('\n') || (tick?'No input this tick':'Before the first solve() call')
    el('code').scrollTop=0
    el('back').disabled=tick===0
    el('next').disabled=tick===end
    el('prevInput').disabled=!times.length || times[0]>=game.time
    el('nextInput').disabled=!times.length || times.at(-1)<=game.time
    overlay.width=canvas.width
    overlay.height=canvas.height
    const ctx=overlay.getContext('2d')
    if (firstMove<=game.time && previous) {
      ctx.beginPath()
      if(firstMove<game.time) ctx.moveTo(previous.x,previous.y)
      for(const event of events) if(event.type==='pointermove')ctx.lineTo(event.x,event.y)
      ctx.strokeStyle='#62e3ca'
      ctx.lineWidth=2
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(pointer.x,pointer.y,Math.max(5,canvas.width/90),0,2*Math.PI)
      ctx.fillStyle=pointer.buttons.length?'#73e8cd':'#172744aa'
      ctx.strokeStyle='white'
      ctx.fill()
      ctx.stroke()
    }
    if (tick===end || finished) {
      pause()
      if (options.probe) {
        const answer=options.probe.answer
        const matches=game.time===result.time && (answer==null ? !finished :
          finished?.time===result.time && JSON.stringify(finished.answer)?.slice(0,2048)===answer)
        el('status').textContent=!matches?'Playback differed from the saved probe.':
          answer==null?'End of probe · No answer submitted':'Probe matched · answer and time'
        return
      }
      if (options.preview || result.status==='code') {
        el('status').textContent=options.preview?'End of saved inputs':'Program stopped at '+game.time+' ms'
        return
      }
      if (result.status==='gave-up' && !finished) {
        el('status').textContent='Recording ended · You gave up'
        return
      }
      const matched=finished && finished.time===result.time &&
        JSON.stringify(finished.answer)===JSON.stringify(result.answer) &&
        JSON.stringify(finished.history)===JSON.stringify(result.history)
      el('status').textContent=matched?'Replay matched · inputs, time and answer':'Replay differed from the recorded run.'
    } else el('status').textContent=''
  }
  async function pump() {
    if (working || closed) return
    working=true
    const start=performance.now()
    try {
      let yielded=start
      while (!closed) {
        if (!player || player.game.frame>target) {
          reset()
          abort=new AbortController()
          player=replayPlayer(canvas,round,abort.signal)
          await player.open()
          continue
        }
        if (player.game.frame===target || finished) break
        previous=player.game.input.pointer
        finished=await player.step(batches.get(player.game.time+tickMs)??[])
        if(performance.now()-yielded>40) {
          el('status').textContent='Seeking tick '+target+'…'
          await new Promise(resolve=>setTimeout(resolve,0))
          yielded=performance.now()
        }
      }
      if (closed) return
      render()
      if (playing) timer=setTimeout(()=>{target++;pump()},Math.max(0,tickMs-performance.now()+start))
    } catch(e) {
      if(!closed) {pause();reset();el('status').textContent=e.message}
    } finally { working=false }
  }
  function go(tick) {
    pause()
    target=Math.max(0,Math.min(end,tick))
    pump()
  }
  el('play').onclick=()=>{
    if(playing){pause();return}
    playing=true
    el('play').textContent='Pause'
    target=target>=end?0:target+1
    pump()
  }
  el('next').onclick=()=>go(target+1)
  el('back').onclick=()=>go(target-1)
  el('prevInput').onclick=()=>go((times.findLast(t=>t<target*tickMs)??0)/tickMs)
  el('nextInput').onclick=()=>go((times.find(t=>t>target*tickMs)??result.time)/tickMs)
  seek.oninput=()=>go(Number(seek.value))
  dialog.onkeydown=event=>{
    if(event.target===seek || !['ArrowLeft','ArrowRight'].includes(event.key))return
    event.preventDefault()
    go(target+(event.key==='ArrowRight'?1:-1))
  }
  if (!options.heading) el('copy').onclick=async()=>{
    try {
      const code=source()
      await navigator.clipboard.writeText(code)
      el('notice').textContent=new TextEncoder().encode(code).length>65536?'Copied · exceeds the 64 KiB submission limit.':'Solver copied.'
    } catch {el('notice').textContent='Clipboard unavailable. Save the JavaScript file instead.'}
  }
  if (!options.heading) el('save').onclick=()=>{
    const link=document.createElement('a')
    const file=new Blob([source()],{type:'text/javascript'})
    if(file.size>65536)el('notice').textContent='Trace exceeds the 64 KiB solver limit. Shorten it before running.'
    link.href=URL.createObjectURL(file)
    link.download='recorded-solver.js'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),10000)
  }
  function close() {
    if(closed)return
    closed=true
    pause()
    reset()
    dialog.close()
    dialog.remove()
  }
  el('close').onclick=close
  dialog.onclose=close
  dialog.showModal()
  if (options.heading) {
    el('seek').focus()
    if (end>1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      playing=true
      el('play').textContent='Pause'
    }
  }
  pump()
  return close
}

import { runRound } from './round.mjs'
import { inspectReplay } from './inspector.mjs'
import { manualTrace, playSample } from './replay.mjs'

async function trial({js,data,instructions,limit,source,calls=0},display,controller=new AbortController()) {
  const timer=setTimeout(()=>controller.abort(),calls?65000:30000)
  try {
    const run=await runRound({js,data,instructions,limit,source,calls,capture:{times:[]}},
      {display,ask:calls?window.requestInference:undefined,signal:controller.signal})
    const {answer,time,history,logs,feedback,failure}=run
    const result=answer===undefined?undefined:{answer,history,time}
    return {time,result,logs,error:feedback||failure}
  } finally {clearTimeout(timer)}
}
window.trial=trial

const $=id=>document.getElementById(id)
async function request(path) {
  const data=await (await fetch(path)).json()
  if (data.error) throw Error(data.error)
  return data
}
let revision,active,manual,recording,closeReplay
function display(image) {
  const canvas=$('screen')
  if (canvas.width!==image.width||canvas.height!==image.height) {
    canvas.width=image.width
    canvas.height=image.height
  }
  canvas.getContext('2d').putImageData(image,0,0)
}
function buttons() {
  $('inspect').hidden=!recording || !!active
  $('lastHuman').hidden=!manual || manual===recording || !!active
  $('stop').disabled=!active || active.human
  $('giveUp').hidden=!active?.trace
  $('play').disabled=!!active
  $('screen').tabIndex=active?.human?0:-1
}
async function run(human=false) {
  active?.abort()
  const controller=active=new AbortController()
  controller.human=human
  recording=null
  $('lastAI').hidden=true
  buttons()
  $('result').removeAttribute('data-outcome')
  $('result').textContent=human?'Playing…':'Running…'
  $('log').textContent=''
  try {
    const sample=await request('/sample/'+$('sample').value)
    if (controller.signal.aborted) return
    $('lastAI').hidden=!sample.replay
    $('lastAI').onclick=()=>{closeReplay=inspectReplay(sample,sample.replay)}
    $('instructions').textContent=sample.instructions
    const play=human && await playSample($('screen'),sample,controller.signal,frame=>{
      if (!controller.trace) {
        controller.trace=manualTrace()
        controller.sample=sample
        buttons()
      }
      controller.trace.observe(frame)
    })
    const {result,time,logs,error}=human ? {result:play,time:play.time,error:play.status==='expired'?'Time expired':''}
      : await trial(sample,display,controller)
    if (active!==controller) return
    if (result?.history) {
      recording={sample,result}
      if (human) manual=recording
    }
    const expected=sample.expected
    const label=error || (expected===undefined?'Ungraded':
      JSON.stringify(expected)===JSON.stringify(result.answer)?'Match':'Mismatch')
    $('result').dataset.outcome=error || label==='Mismatch' ? 'fail' : label==='Match' ? 'pass' : 'neutral'
    $('result').textContent=label+' · '+time+' ms'
    $('log').textContent=JSON.stringify({answer:result?.answer,expected,logs,history:result?.history},null,2)
  } catch (e) {
    if (active===controller) {
      $('result').dataset.outcome='fail'
      $('result').textContent=e.message
    }
  }
  finally {if(active===controller) {active=null;buttons()}}
}
async function poll() {
  try {
    const data=await request('/status')
    if (revision!==data.revision) {
      const first=!revision
      revision=data.revision
      $('title').textContent=data.title+' · '+data.version
      const id=$('sample').value
      $('sample').replaceChildren(...data.ids.map((value,i)=>new Option((i+1)+' / '+data.ids.length+' · '+value,value)))
      if (data.ids.includes(id)) $('sample').value=id
      if (!data.ids.includes(id)) {manual=recording=null;buttons()}
      if (first||$('auto').checked && !active?.human && !document.querySelector('.soe-trace')) void run()
      else if(!active?.human) {
        $('result').removeAttribute('data-outcome')
        $('result').textContent='Changes saved · Run again'
      }
    }
  } catch(e) {revision=null;$('result').dataset.outcome='fail';$('result').textContent=e.message}
  setTimeout(poll,700)
}
if ($('screen')) {
  $('sample').onchange=()=>{manual=null;run()}
  $('run').onclick=()=>run()
  $('play').onclick=()=>run(true)
  $('inspect').onclick=()=>{closeReplay=inspectReplay(recording.sample,recording.result)}
  $('lastHuman').onclick=()=>{closeReplay=inspectReplay(manual.sample,manual.result)}
  window.addEventListener('pagehide',()=>{closeReplay?.();active?.abort()})
  $('giveUp').onclick=()=>{
    if (!active?.trace) return
    const result=active.trace.result
    manual=recording={sample:active.sample,result}
    active.abort()
    active=null
    buttons()
    $('result').dataset.outcome='fail'
    $('result').textContent='You gave up'
    $('log').textContent=JSON.stringify({history:result.history},null,2)
  }
  $('stop').onclick=()=>{active?.abort();active=null;buttons();$('result').textContent='Stopped'}
  poll()
}

import setup, { viewport } from './client/Challenge.jsx'
import { startGame } from './.sdk/game.mjs'

const root = document.getElementById('root')
let started = false
let respond

function launch({ data, limit, instructions, accelerated }) {
  root.style.width = '100%'
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'display:block;width:100%;height:auto'
  canvas.setAttribute('aria-label', instructions)
  root.append(canvas)
  const {width, height} = viewport
  startGame(canvas, { width, height, setup, data, duration:limit, instructions }, {
    accelerated,
    onError: error => parent.postMessage({ type:'error', error }, '*'),
    onFinish: result => parent.postMessage({ type:'answer', ...result }, '*'),
    observe(observation, receive) {
      respond = receive
      parent.postMessage({ type:'observe', observation }, '*', [observation.pixels])
    },
  })
}
window.addEventListener('message', event => {
  if (event.source !== parent) return
  if (event.data?.type === 'actions') {
    respond?.(event.data.packet)
    return
  }
  if (started || event.data?.type !== 'round') return
  started = true
  try { launch(event.data) }
  catch (error) { parent.postMessage({ type:'error', error:error.message }, '*') }
})
parent.postMessage({ type:'ready', viewport }, '*')

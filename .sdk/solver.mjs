import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core'
import variant from '@jitl/quickjs-singlefile-cjs-release-sync'
import { maxEvents } from './controller.mjs'
import { loadOpenCV, installOpenCV, checkSolverMemory, solverBytes } from './opencv.mjs'

export const engine = newQuickJSWASMModuleFromVariant(variant)
let vm
let budget = 1500

export async function prepareOpenCV(source) {
  const loading = loadOpenCV(source)
  if (!loading) return
  self.postMessage({ opencvLoading:true })
  try {
    const library = await loading
    self.postMessage({ opencvLoading:false })
    return library
  } catch {
    throw Error('Could not load OpenCV.js. Try reloading the page.')
  }
}

// Everything in this string runs inside QuickJS. The host validates the batch again.
const interfaceCode = `
function playFrame(info, pixels) {
  const actions = []
  const logs = []
  let wait = info.tickMs
  function push(action) {
    if (actions.length >= ${maxEvents}) throw Error("Too many actions in one update.")
    actions.push(action)
  }
  function move(x, y) { push({ type: "pointermove", x, y }) }
  function down(button = "left") { push({ type: "pointerdown", button }) }
  function up(button = "left") { push({ type: "pointerup", button }) }
  let ask, capture = false
  const ai = info.ai && {
    ...info.ai,
    capture() { capture = true },
    ask(prompt) {
      if (info.ai.status === "pending" || ask !== undefined) throw Error("Wait for the current AI reply.")
      if (typeof prompt !== "string" || !prompt.trim()) throw Error("Give ai.ask a prompt.")
      ask = prompt
    }
  }
  const view = { ...info, pixels: new Uint8Array(pixels), status: "running" }
  const result = solve({
    ...view, ai, observe: () => view, move, down, up,
    log(value) {
      if (logs.length < 4) logs.push((JSON.stringify(value) ?? "undefined").slice(0,512))
    },
    click(x, y, button) { move(x, y); down(button); up(button) },
    drag(x1, y1, x2, y2) { move(x1, y1); down(); move(x2, y2); up() },
    keyDown(key) { push({ type: "keydown", key }) },
    keyUp(key) { push({ type: "keyup", key }) },
    type(text) { push({ type: "text", text }) },
    scroll(x, y) { push({ type: "scroll", x, y }) },
    cancel() { push({ type: "cancel" }) },
    wait(ms) { wait = ms }
  })
  if (result && typeof result.then === "function") throw Error("Use a synchronous solve(challenge) function.")
  if (!Number.isFinite(wait) || wait < 0) throw Error("Use a nonnegative wait in milliseconds.")
  const batch = JSON.stringify({ actions, wait, logs, ...(ai ? {ask, capture} : {}) })
  if (batch.length > 65536) throw Error("Input batch is too large.")
  return batch
}
`

function evaluate(code) {
  const result = vm.evalCode(code, 'solver.js')
  if (result.error) {
    const message = vm.getProp(result.error, 'message')
    const detail = vm.typeof(message) === 'string' ? vm.getString(message) : ''
    message.dispose()
    result.error.dispose()
    throw Error(detail === 'interrupted' ? 'Time limit reached (1.5 s).' : detail.slice(0,240) || 'Solver error.')
  }
  return result.value
}

export async function runLive({ source, observation }) {
  try {
    const library = !vm && await prepareOpenCV(source)
    const module = await engine
    const start = performance.now()
    const deadline = start + budget
    if (!vm) {
      vm = module.newContext()
      vm.runtime.setMemoryLimit(solverBytes)
      vm.runtime.setMaxStackSize(512 * 1024)
      installOpenCV(vm, library)
      vm.runtime.setInterruptHandler(() => performance.now() >= deadline)
      evaluate('"use strict";\nconst solve = (() => {\n' + source + '\n;return solve\n})();\n' + interfaceCode).dispose()
    }
    vm.runtime.setInterruptHandler(() => performance.now() >= deadline)
    const { pixels, ...info } = observation
    vm.setProp(vm.global, 'frameBuffer', vm.undefined)
    checkSolverMemory(vm, pixels.byteLength)
    const frame = vm.newArrayBuffer(pixels)
    vm.setProp(vm.global, 'frameBuffer', frame)
    frame.dispose()
    const value = evaluate('playFrame(' + JSON.stringify(info) + ', frameBuffer)')
    const json = vm.getString(value)
    value.dispose()
    checkSolverMemory(vm)
    if (json.length > 65536) throw Error('Input batch is too large.')
    budget -= performance.now() - start
    if (budget <= 0) throw Error('Time limit reached (1.5 s).')
    self.postMessage(JSON.parse(json))
  } catch (error) {
    self.postMessage({ error: error.message || 'Solver error.' })
  }
}

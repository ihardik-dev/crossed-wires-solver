import { createController, maxEvents, normalize, reservedKey, tickMs } from './controller.mjs'

// Bind only to the game surface. Raw browser events stay in the adapter.
export function bindInput(canvas, push) {
  const abort = new AbortController()
  const listen = (target, name, fn) => target.addEventListener(name, fn, { signal: abort.signal })
  let pointerId = null, buttons = 0
  const pressed = new Map()
  let previousX = 0, previousY = 0
  function cancel() {
    pressed.clear()
    pointerId = null
    buttons = 0
    push({ type: 'cancel' })
  }
  function move(event) {
    const bounds = canvas.getBoundingClientRect()
    const position = normalize({
      type: 'pointermove',
      x: (event.clientX - bounds.left) * canvas.width / bounds.width,
      y: (event.clientY - bounds.top) * canvas.height / bounds.height,
    }, canvas.width, canvas.height)
    // Skip duplicate samples before they can exhaust the bounded browser queue.
    if (position.x === previousX && position.y === previousY) return
    previousX = position.x
    previousY = position.y
    push(position)
  }
  function pointer(event) {
    if (!event.isPrimary || (pointerId !== null && event.pointerId !== pointerId)) return
    if (event.type === 'pointerdown') {
      canvas.focus({ preventScroll: true })
      canvas.setPointerCapture(event.pointerId)
      pointerId = event.pointerId
    }
    if (pointerId === null && event.buttons) return
    move(event)
    for (const [bit, button] of [[1,'left'],[2,'right'],[4,'middle']]) {
      if ((event.buttons ^ buttons) & bit) {
        push({ type: event.buttons & bit ? 'pointerdown' : 'pointerup', button })
      }
    }
    buttons = event.buttons
    if (!buttons) pointerId = null
  }
  for (const name of ['pointermove','pointerdown','pointerup']) listen(canvas, name, pointer)
  for (const name of ['pointercancel','lostpointercapture']) {
    listen(canvas, name, event => { if (pointerId === event.pointerId) cancel() })
  }
  listen(canvas, 'blur', cancel)
  listen(window, 'blur', () => { if (buttons || pressed.size) cancel() })
  listen(canvas, 'contextmenu', event => event.preventDefault())
  listen(canvas, 'wheel', event => {
    if (document.activeElement !== canvas || event.ctrlKey) return
    event.preventDefault()
    move(event)
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.height : 1
    push({ type: 'scroll', x: event.deltaX * scale, y: event.deltaY * scale })
  })
  listen(canvas, 'keydown', event => {
    if (event.metaKey || event.ctrlKey || reservedKey(event.key) || event.isComposing) return
    event.preventDefault()
    if (event.repeat) return
    const key = event.key === ' ' ? 'Space' : event.key
    if (!key || key.length > 32) return
    pressed.set(event.code || key, key)
    push({ type: 'keydown', key })
    // Older cached player workers expect the explicit text paired with a key.
    if ([...event.key].length === 1) push({ type: 'text', text: event.key })
  })
  listen(canvas, 'keyup', event => {
    const code = event.code || (event.key === ' ' ? 'Space' : event.key)
    if (!pressed.has(code)) return
    push({ type: 'keyup', key: pressed.get(code) })
    pressed.delete(code)
  })
  listen(canvas, 'compositionend', event => {
    if (event.data) push({ type: 'text', text: event.data.slice(0,256) })
  })
  return () => abort.abort()
}

export function startGame(canvas, round, { onFinish, onError, observe, replay, onFrame, accelerated = false }) {
  const { width, height, setup, data } = round
  const controller = createController(round, { fromHost: !!canvas.hostCaptures })
  const { game } = controller
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const dispose = setup({ challenge: game, game, ctx, data: structuredClone(data), submit: game.submit })
  let pending = [], waiting = false, delay = 0, cursor = 0
  let frame, stopped = false, last = accelerated && observe ? 0 : performance.now()
  const detach = observe || replay ? null : bindInput(canvas, event => {
    if (pending.length < maxEvents) pending.push(event)
    else fail(Error('Too many actions in one update.'))
  })

  function stop() {
    if (stopped) return
    stopped = true
    clearTimeout(frame)
    detach?.()
    if (typeof dispose === 'function') dispose()
  }
  function fail(error) {
    stop()
    onError(error.message)
  }
  function receive(packet) {
    if (!waiting || stopped) return
    if (!Array.isArray(packet.actions) || !Number.isFinite(packet.wait) || packet.wait < 0) {
      return fail(Error('Invalid input batch.'))
    }
    if (packet.rebase) last = performance.now() - tickMs
    pending = packet.actions
    waiting = false
    delay = Math.max(1, Math.ceil(packet.wait / tickMs))
    schedule()
  }
  function schedule() {
    // Wall time paces the preview. Every observation still gets its own tick.
    // Fast playback yields via postMessage, preserving all intermediate inputs.
    if (accelerated && observe) return queueMicrotask(() => advance(last + tickMs))
    frame = setTimeout(() => advance(performance.now()), Math.max(0, last + tickMs - performance.now()))
  }
  function render() {
    onFrame?.(game)
    if (game.status !== 'running') {
      const result = { status: game.status, time: game.time, answer: controller.answer, history: game.history }
      stop()
      onFinish(result)
    } else if (observe && delay <= 0) {
      waiting = true
      const pixels = canvas.hostCaptures ? null : ctx.getImageData(0, 0, width, height).data.buffer
      observe({ width, height, pixels, instructions: game.instructions, time: game.time,
        remaining: game.remaining, input: game.input, tickMs }, receive)
    } else {
      schedule()
    }
  }
  function advance(now) {
    if (stopped) return
    try {
      if (now - last < tickMs) {
        schedule()
        return
      }
      while (now - last >= tickMs && game.status === 'running') {
        if (replay) {
          while (cursor < replay.length && replay[cursor].time === game.time + tickMs) {
            pending.push(replay[cursor++])
          }
        }
        controller.step(pending)
        pending = []
        last += tickMs
        if (observe && --delay === 0) break
      }
      render()
    } catch (error) { fail(error) }
  }
  try { render() } catch (error) { fail(error) }
  return stop
}

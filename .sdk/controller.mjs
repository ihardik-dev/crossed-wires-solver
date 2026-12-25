// Virtual coordinates and one shared simulation clock for every input source.
export const tickMs = 20
export const maxEvents = 128
const buttons = ['left', 'middle', 'right']

// Public visual randomness is separate from the verifier's private seed.
function visualSeed(data) {
  let seed = 2166136261
  for (const char of JSON.stringify(data ?? null)) {
    seed = Math.imul(seed ^ char.codePointAt(0), 16777619)
  }
  return seed >>> 0
}

function coordinate(value, limit) {
  if (!Number.isFinite(value)) throw Error('Expected a finite coordinate.')
  return Math.min(limit - 1, Math.max(0, Math.round(value)))
}

function wheelDelta(value) {
  return Math.round(Math.max(-4096, Math.min(4096, value))) || 0
}

// Navigation and browser shortcuts stay outside the challenge on both paths.
export function reservedKey(key) {
  return key === 'Tab' || key === 'Control' || key === 'Meta'
}

function printable(key) {
  if (key === 'Space') return ' '
  return [...key].length === 1 && !/[\x00-\x1F\x7F]/.test(key) ? key : null
}

export function normalize(event, width, height) {
  const { type, button = 'left', key, text, x, y } = event
  switch (type) {
    case 'pointermove':
      return { type, x: coordinate(x, width), y: coordinate(y, height) }
    case 'pointerdown':
    case 'pointerup':
      if (!buttons.includes(button)) throw Error('Unknown pointer button.')
      return { type, button }
    case 'keydown':
    case 'keyup':
      if (typeof key !== 'string' || !key || key.length > 32) throw Error('Invalid key.')
      return { type, key: key === ' ' ? 'Space' : key }
    case 'text':
      if (typeof text !== 'string' || text.length > 256) throw Error('Expected up to 256 characters.')
      return { type, text }
    case 'scroll':
      if (![x,y].every(Number.isFinite)) throw Error('Expected two scroll deltas.')
      return { type, x: wheelDelta(x), y: wheelDelta(y) }
    case 'cancel':
      return { type }
    default:
      throw Error('Unknown game input.')
  }
}

export function createController({ width, height, duration, instructions = '', data }, { fromHost = false } = {}) {
  if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 2048)) throw Error('Invalid game dimensions.')
  if (!Number.isInteger(duration) || duration <= 0 || duration > 300000) throw Error('Invalid game duration.')
  let time = 0, x = 0, y = 0, scrollX = 0, scrollY = 0
  let seed = visualSeed(data)
  let answer, status = 'running'
  const held = new Set()
  const keys = new Set()
  const listeners = new Map()
  const history = []
  let events = []

  function snapshot() {
    return {
      pointer: { x, y, buttons: [...held] },
      keyboard: { keys: [...keys] },
      scroll: { x: scrollX, y: scrollY },
      events: events.slice(),
    }
  }

  function subscribe(type, handler) {
    if (!listeners.has(type)) listeners.set(type, new Set())
    const handlers = listeners.get(type)
    handlers.add(handler)
    return () => handlers.delete(handler)
  }

  const game = Object.freeze({
    width, height, instructions, tickMs,
    get frame() { return time / tickMs },
    get time() { return time },
    get remaining() { return Math.max(0, duration - time) },
    get status() { return status },
    get input() { return snapshot() },
    get history() { return history.slice() },
    on: subscribe,
    update: handler => subscribe('update', handler),
    random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    },
    submit(value) {
      if (status !== 'running') return
      const json = JSON.stringify(value)
      if (json === undefined || json.length > 65536) throw Error('Submit a JSON answer up to 65536 characters.')
      answer = JSON.parse(json)
      status = 'submitted'
    },
  })

  // Canonicalize before dispatch so neither callbacks nor the sandbox can see
  // redundant adapter events. A recorded batch must also survive a second pass.
  function canonical(raw) {
    const nextKeys = new Set(keys)
    const nextButtons = new Set(held)
    let px = x, py = y
    const out = []
    for (let i = 0; i < raw.length; i++) {
      const event = raw[i]
      const { type, key, button, text } = event
      if ((type === 'keydown' || type === 'keyup') && reservedKey(key)) continue
      if (type === 'pointermove') {
        if (event.x === px && event.y === py) continue
        px = event.x
        py = event.y
      } else if (type === 'pointerdown') {
        if (nextButtons.has(button)) continue
        nextButtons.add(button)
      } else if (type === 'pointerup') {
        if (!nextButtons.delete(button)) continue
      } else if (type === 'keydown') {
        // Accept explicit keydown + text pairs from recordings and older clients.
        const value = printable(key)
        if (value && raw[i+1]?.type === 'text' && raw[i+1].text === value) i++
        if (nextKeys.has(key)) continue
        nextKeys.add(key)
        out.push(event)
        if (value) out.push({type:'text', text:value})
        continue
      } else if (type === 'keyup') {
        if (!nextKeys.delete(key)) continue
      } else if (type === 'text') {
        if (!text) continue
        // A single character is a tap. A multi-character commit (e.g. IME)
        // remains one text event so existing challenges can consume whole tokens.
        const name = text === ' ' ? 'Space' : text
        if (printable(name) === text && !nextKeys.has(name)) {
          out.push({type:'keydown',key:name}, event, {type:'keyup',key:name})
          continue
        }
      } else if (type === 'scroll') {
        if (!event.x && !event.y) continue
      } else if (type === 'cancel') {
        if (!nextKeys.size && !nextButtons.size) continue
        nextKeys.clear()
        nextButtons.clear()
      }
      out.push(event)
    }
    if (out.length > maxEvents) throw Error('Too many input events after normalization.')
    return out
  }

  function apply(event) {
    const { type, button, key } = event
    if (type === 'pointermove') { x = event.x; y = event.y }
    if (type === 'pointerdown' || type === 'pointerup') {
      const down = type === 'pointerdown'
      if (held.has(button) === down) return
      if (down) held.add(button)
      else held.delete(button)
      event = { ...event, x, y }
    }
    if (type === 'keydown' || type === 'keyup') {
      const down = type === 'keydown'
      if (keys.has(key) === down) return
      if (down) keys.add(key)
      else keys.delete(key)
    }
    if (type === 'scroll') { scrollX += event.x; scrollY += event.y }
    if (type === 'cancel') { held.clear(); keys.clear() }

    const record = Object.freeze({ ...event, time })
    events.push(record)
    history.push(record)
    for (const handler of listeners.get(type) ?? []) handler(record)
  }

  function step(batch = []) {
    if (status !== 'running') return
    if (!Array.isArray(batch) || batch.length > maxEvents) throw Error('Too many actions in one update.')
    // Embedded players follow their host's event protocol, including older
    // hosts. Only the host or a standalone game should expand text into taps.
    const raw = batch.map(event => normalize(event, width, height))
    const normalized = fromHost || !raw.length ? raw : canonical(raw)
    if (history.length + normalized.length > 30000) throw Error('Game input limit reached.')
    events = []
    scrollX = scrollY = 0
    time += tickMs
    for (const event of normalized) {
      apply(event)
      if (status !== 'running') return
    }
    for (const handler of listeners.get('update') ?? []) {
      handler(snapshot(), tickMs)
      if (status !== 'running') return
    }
    if (time >= duration) status = 'expired'
  }
  return { game, step, get answer() { return answer } }
}

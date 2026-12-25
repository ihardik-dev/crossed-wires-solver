// Each invocation runs from scratch. Only JSON values cross the boundary.
export async function invokeIsolated(engine, server, method, ...args) {
  const vm = (await engine).newContext()
  try {
    vm.runtime.setMemoryLimit(32 * 1024 * 1024)
    vm.runtime.setMaxStackSize(512 * 1024)
    const deadline = Date.now() + 1000
    vm.runtime.setInterruptHandler(() => Date.now() > deadline)
    vm.unwrapResult(vm.evalCode("globalThis.Date=undefined; Math.random=()=>{throw Error('Use the supplied random() in generate()')}")).dispose()
    const code = server + '\n;(' + call + ')(challenge, ' + JSON.stringify(method)
      + ', JSON.parse(' + JSON.stringify(JSON.stringify(args)) + '))'
    const result = vm.evalCode(code)
    if (result.error) {
      const error = vm.dump(result.error)
      result.error.dispose()
      throw Error(method + ' failed. ' + String(error?.message ?? error).slice(0,250))
    }
    const value = vm.getString(result.value)
    result.value.dispose()
    return JSON.parse(value)
  } finally { vm.dispose() }
}

// Keep the exact same guest code after bundling for Deno and Node.
const call = String.raw`function call(api, method, args) {
  if (typeof api[method] !== 'function') throw Error('Export ' + method + '() from server/challenge.ts')
  if (method === 'generate') {
    const seed = args[0]
    // xoshiro128** for repeatable visual layouts. Keep the round seed private.
    const state = seed.match(/.{8}/g).map(hex => parseInt(hex,16))
    function random() {
      const n = Math.imul(state[1], 5)
      const value = Math.imul((n << 7) | (n >>> 25), 9)
      const t = state[1] << 9
      state[2] ^= state[0]
      state[3] ^= state[1]
      state[1] ^= state[2]
      state[0] ^= state[3]
      state[2] ^= t
      state[3] = (state[3] << 11) | (state[3] >>> 21)
      return (value >>> 0) / 4294967296
    }
    args = [{ random }]
  }
  const output = api[method](...args)
  if (output === undefined || typeof output?.then === 'function') throw Error('Return a synchronous JSON value.')
  const json = JSON.stringify(output)
  if (json.length > 1000000) throw Error('Round data exceeds 1M characters.')
  return json
}`

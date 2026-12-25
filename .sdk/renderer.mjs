// Only the trusted runtime becomes worker source. Uploaded code travels as data
// into QuickJS, behind an additional opaque origin and network-denying CSP.
function relay() {
  let worker
  window.onmessage = ({source,data}) => {
    if (source !== parent) return
    if (worker) return worker.postMessage(data)
    try {
      const url = URL.createObjectURL(new Blob([data.runtime],{type:'text/javascript'}))
      worker = new Worker(url)
      URL.revokeObjectURL(url)
      worker.onerror = () => parent.postMessage({type:'error'},'*')
      worker.onmessage = ({data}) => {
        const buffer = data?.observation?.pixels
        parent.postMessage(data,'*',buffer instanceof ArrayBuffer ? [buffer] : [])
      }
      worker.postMessage({type:'init',js:data.js})
    } catch { parent.postMessage({type:'error'},'*') }
  }
  parent.postMessage({type:'relay'},'*')
}

let runtime
export function preloadPlayer() {
  runtime ??= fetch('/assets/challenge-v1.js').then(response=>{
    if (!response.ok) throw Error('Player unavailable')
    return response.text()
  }).catch(error=>{
    runtime=undefined
    throw error
  })
  return runtime
}

export function openPlayer(js, receive, fail) {
  const frame = document.createElement('iframe')
  frame.hidden = true
  frame.sandbox = 'allow-scripts'
  frame.referrerPolicy = 'no-referrer'
  const csp = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'"
  frame.srcdoc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="'+csp+'"><script>('+relay.toString()+')()</script>'
  let active=true, booted=false
  function postMessage(message) {
    if (active) frame.contentWindow.postMessage(message,'*')
  }
  async function message(event) {
    if (!active || event.source!==frame.contentWindow) return
    if (booted) return receive(event)
    if (event.data?.type!=='relay') return fail()
    booted=true
    try {
      postMessage({runtime:await preloadPlayer(), js})
    } catch {
      if (active) fail()
    }
  }
  window.addEventListener('message',message)
  document.body.append(frame)
  return {
    postMessage,
    terminate() {
      active=false
      window.removeEventListener('message',message)
      frame.remove()
    },
  }
}

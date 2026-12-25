const api = 'https://openrouter.ai/api/v1'
const privacy = { credentials:'omit', redirect:'error', referrerPolicy:'no-referrer' }
export const outputLimit = 1024

function randomHex() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function authorization(origin) {
  const verifier = randomHex()
  const state = randomHex()
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  const challenge = btoa(String.fromCharCode(...new Uint8Array(hash))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '')
  const url = new URL('https://openrouter.ai/auth')
  url.search = new URLSearchParams({
    callback_url: origin + '/openrouter.html', code_challenge:challenge, code_challenge_method:'S256',
    key_label:'SetOfEyes SDK', limit:'1.00', expiration:'1-day', state,
  })
  return { url, state, verifier }
}

export async function exchange(session, reply, signal) {
  if (reply?.state !== session.state || !reply.code || typeof reply.code !== 'string')
    throw Error('OpenRouter connection declined or invalid.')
  const response = await fetch(api + '/auth/keys', {
    ...privacy, signal, method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({code:reply.code, code_verifier:session.verifier, code_challenge_method:'S256'}),
  })
  if (!response.ok) throw Error('OpenRouter could not connect. Try again.')
  const { key } = await response.json()
  if (!key || typeof key !== 'string') throw Error('OpenRouter returned no key.')
  return key
}

function price(value) {
  return (typeof value === 'string' && value.trim() || typeof value === 'number') &&
    Number.isFinite(+value) && +value >= 0 ? +value : NaN
}

export function catalog(data) {
  const choices = []
  for (const {id, name, architecture, pricing, supported_parameters} of data) {
    if (!architecture?.input_modalities?.includes('image') || !architecture.output_modalities?.includes('text') ||
        !supported_parameters?.includes('max_tokens') || !pricing || !id || id === 'openrouter/auto') continue
    const input = price(pricing.prompt)
    const output = price(pricing.completion)
    const image = price(pricing.image ?? 0)
    const request = price(pricing.request ?? 0)
    if (![input,output,image,request].every(Number.isFinite)) continue
    choices.push({id, name:name || id, input, output, image, request})
  }
  return choices.sort((a,b) => a.name.localeCompare(b.name))
}

export async function loadModels(signal) {
  const response = await fetch(api + '/models', {...privacy, signal})
  if (!response.ok) throw Error('Catalog unavailable.')
  const models = catalog((await response.json()).data)
  if (!models.length) throw Error('No compatible models.')
  return models
}

// Model listings vary between per-image and image-token billing. Estimate
// ordinary input at 1k tokens / frame, with an extra allowance before sending.
export function estimate(model, frames = 1, reserve = false) {
  const tokens = reserve ? 2048 : 1000
  return model.request + (reserve ? 3072 : 256) * model.input +
    frames * Math.max(tokens * model.input, model.image) + (reserve ? outputLimit : 256) * model.output
}

export function money(value) {
  if (!value) return '$0.00'
  return value < .00001 ? '<$0.00001' : '$' + value.toFixed(value >= 1 ? 2 : 5).replace(/(\.\d\d\d*?)0+$/, '$1')
}

export async function infer({key, model, prompt, frames, signal}) {
  const response = await fetch(api + '/chat/completions', {
    ...privacy, signal:AbortSignal.any([signal, AbortSignal.timeout(45000)]),
    method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer ' + key},
    body:JSON.stringify({
      model:model.id, max_tokens:outputLimit, stream:false, modalities:['text'],
      provider:{ data_collection:'deny', require_parameters:true, max_price:{
        prompt:model.input * 1e6, completion:model.output * 1e6, request:model.request, image:model.image,
      } },
      messages:[{role:'user',content:[
        {type:'text', text:prompt},
        ...frames.map(url => ({type:'image_url', image_url:{url}})),
      ]}],
    }),
  })
  if (!response.ok) throw Error(({
    401:'Check your OpenRouter key or reconnect with --connect.', 402:'Check your OpenRouter balance and key limit.',
    404:'No provider matches the price and privacy settings. Choose another model.',
    429:'OpenRouter rate limit reached. Try again later.',
  })[response.status] || 'OpenRouter request failed (HTTP ' + response.status + ').')
  const result = await response.json()
  const cost = result.usage?.cost
  if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0)
    throw Error('Missing usage cost. Check OpenRouter activity.')
  const content = result.choices?.[0]?.message?.content
  return {cost, text: typeof content === 'string' ? content.trim().slice(0,8192) : ''}
}

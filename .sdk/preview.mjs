import { buildPlayer } from './draw-build.mjs'
import { createServer } from 'node:http'
import { readFileSync, watch } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { build } from 'esbuild'
import { bundle, invoke, runtime, seed } from './build.mjs'

export async function preview(port = 5179) {
  let files, buildError, revision = 0, requested = 0
  const rounds = new Map()
  async function rebuild() {
    const update = ++requested
    try {
      const result = await bundle()
      if (update !== requested) return
      // Filesystem sync can report metadata changes during a round or replay.
      if (!buildError && isDeepStrictEqual(files,result)) return
      files = result
      buildError = null
    } catch (error) {
      if (update !== requested) return
      buildError = error.message
      console.error(buildError)
    }
    revision = update
    rounds.clear()
  }
  await rebuild()
  let solverBundle, playerBundle
  const server = createServer(async (req,res) => {
    const origin = 'http://127.0.0.1:' + server.address().port
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Content-Type','application/json')
    const send = value => res.end(JSON.stringify(value))
    if (req.headers.host !== origin.slice(7) || (req.headers.origin && req.headers.origin !== origin)) {
      res.writeHead(403)
      return res.end()
    }
    try {
      if (req.url === '/' && req.method === 'GET') {
        res.setHeader('Content-Type','text/html; charset=utf-8')
        return res.end(readFileSync(runtime('preview.html')))
      }
      if (req.url === '/status') {
        const {thumbnail, ...meta} = files?.meta ?? {}
        return send({revision, meta, thumbnail:!!thumbnail, error:buildError})
      }
      if (req.method === 'GET' && req.url === '/thumbnail.png?v=' + revision && !buildError && files?.meta.thumbnail) {
        res.setHeader('Content-Type','image/png')
        return res.end(Buffer.from(files.meta.thumbnail,'base64'))
      }
      if (req.method === 'GET' && req.url==='/assets/challenge-v1.js') {
        res.setHeader('Content-Type','text/javascript')
        playerBundle ??= await buildPlayer()
        return res.end(playerBundle)
      }
      if (req.method === 'GET' && ['/renderer.mjs','/game.mjs','/controller.mjs','/inspector.mjs','/replay.mjs'].includes(req.url)) {
        res.setHeader('Content-Type','text/javascript')
        return res.end(readFileSync(runtime(req.url.slice(1))))
      }
      if (req.method === 'GET' && /^\/solver(?:-[\w-]+)?\.js$/.test(req.url)) {
        solverBundle ??= await build({
          entryPoints:{ solver:runtime('live.worker.mjs') }, bundle:true, write:false,
          outdir:'solver', chunkNames:'solver-[hash]', splitting:true,
          format:'esm', platform:'browser', external:['fs','path','crypto'], target:'es2020',
        })
        const chunk = solverBundle.outputFiles.find(f => f.path.replaceAll('\\','/').endsWith(req.url))
        if (!chunk) { res.statusCode = 404; return res.end() }
        res.setHeader('Content-Type','text/javascript')
        return res.end(chunk.contents)
      }
      if (req.method !== 'POST' || req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') throw Error('Invalid preview request')
      if (buildError) throw Error(buildError)
      const current = files
      if (req.url === '/round') {
        const id = randomUUID()
        const { publicData, privateState } = await invoke(current.server, 'generate', seed())
        if (rounds.size >= 64) rounds.delete(rounds.keys().next().value)
        rounds.set(id, { privateState, expires: Date.now() + (current.meta.timeLimit + 305) * 1000 })
        return send({ id, publicData, js:current.js, css:current.css })
      }
      if (req.url === '/verify') {
        let raw = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          raw += chunk
          if (raw.length > 4000000) throw Error('Answer or input history too large.')
        }
        const {id, answer, history = [], time = 0} = JSON.parse(raw)
        if (answer === undefined || JSON.stringify(answer).length > 65536) throw Error('Invalid answer.')
        if (!Array.isArray(history) || history.length > 30000 || !Number.isInteger(time) || time < 0 || time > files.meta.timeLimit * 1000)
          throw Error('Invalid input history.')
        const round = rounds.get(id)
        rounds.delete(id)
        if (!round || Date.now() >= round.expires) throw Error('Round expired or already submitted.')
        const correct = await invoke(current.server,'verify',round.privateState,answer,{ history, time })
        if (typeof correct !== 'boolean') throw Error('verify() must return a boolean')
        return send({correct})
      }
      throw Error('Unknown preview route')
    } catch (e) {
      res.statusCode = 400
      send({error:e.message})
    }
  })
  await new Promise((resolve,reject) => server.once('error',reject).listen(port,'127.0.0.1',resolve))
  let timer
  watch('.', {recursive:true}, (_,path) => {
    if (!path || !/^(client|server|assets|thumbnail\.|setofeyes\.json)/i.test(path)) return
    clearTimeout(timer)
    timer = setTimeout(rebuild,150)
  })
  console.log('Creator preview    http://127.0.0.1:' + server.address().port + '/')
}

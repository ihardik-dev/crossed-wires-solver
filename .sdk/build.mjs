import { build } from 'esbuild'
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { resolve, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core'
import variant from '@jitl/quickjs-singlefile-cjs-release-sync'
import { invokeIsolated } from './invoke.mjs'
import { validThumbnail } from './thumbnail.mjs'

const engine = newQuickJSWASMModuleFromVariant(variant)
export const seed = () => randomUUID().replaceAll('-','')
export const hash = value => createHash('sha256').update(value).digest('hex')
export const runtime = file => fileURLToPath(new URL(file, import.meta.url))

export const invoke = (...args) => invokeIsolated(engine, ...args)

function config() {
  const { id, version, title, instructions = '', categories, timeLimit } = JSON.parse(readFileSync('setofeyes.json','utf8'))
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) throw Error('Keep the project ID from setofeyes.json.')
  if (typeof version !== 'string' || !/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(version)) throw Error('Use a version like 1.0.1.')
  if (typeof title !== 'string' || !title.trim() || title.length > 80) throw Error('Invalid title (1–80 characters).')
  if (typeof instructions !== 'string' || instructions.length > 400) throw Error('Instructions must be a string of up to 400 characters.')
  if (!Array.isArray(categories) || !categories.length || categories.length>16 || categories.some(c => typeof c !== 'string' || !c.trim() || c.length > 40))
    throw Error('Add 1–16 categories, each up to 40 characters.')
  if (!Number.isInteger(timeLimit) || timeLimit < 5 || timeLimit > 300) throw Error('Set timeLimit to 5–300 seconds.')
  return { id, version, title, instructions:instructions.trim() ? instructions : '', categories, timeLimit }
}

async function thumbnail() {
  const files = readdirSync('.').filter(name => /^thumbnail\.(png|jpe?g|webp)$/i.test(name))
  if (!files.length) return
  if (files.length > 1) throw Error('Keep only one thumbnail next to setofeyes.json.')
  const [name] = files
  const stat = lstatSync(name)
  if (!stat.isFile() || stat.size > 5 * 1024 * 1024)
    throw Error(name + ' must be a regular image file up to 5 MiB.')
  const bytes = readFileSync(name)
  const signature = bytes.toString('latin1', 0, 12)
  const { default: sharp } = await import('sharp')
  try {
    if (!signature.startsWith('\x89PNG\r\n\x1a\n') && !signature.startsWith('\xff\xd8\xff') &&
        !(signature.startsWith('RIFF') && signature.endsWith('WEBP'))) throw Error()
    const image = sharp(bytes, { limitInputPixels: 25000000, failOn: 'warning' })
    if (((await image.metadata()).pages ?? 1) > 1) throw Error()
    const png = await image.autoOrient().resize(96,96).ensureAlpha().png().toBuffer()
    const value = png.toString('base64')
    if (validThumbnail(value)) return value
  } catch {}
  throw Error('Check ' + name + '. Use a still PNG, JPEG or WebP up to 25 megapixels.')
}

export async function bundle() {
  const meta = config()
  const image = await thumbnail()
  if (image) meta.thumbnail = image
  const common = {
    absWorkingDir: process.cwd(), bundle: true, write: false, logLevel: 'silent', target: 'es2020', format:'iife',
    loader: Object.fromEntries(['.png','.jpg','.jpeg','.svg','.webp','.gif','.woff2','.mp3','.wav','.glb'].map(ext => [ext,'dataurl'])),
    define: { 'process.env.NODE_ENV': '"production"' },
  }
  const client = await build({ ...common, outfile:'client.js', jsx:'automatic', metafile:true,
    stdin: {
      contents: readFileSync(runtime('player.jsx'),'utf8'),
      resolveDir: process.cwd(), loader: 'jsx',
    },
  })
  for (const path of Object.keys(client.metafile.inputs)) {
    if (path === '<stdin>') continue
    const parts = relative(process.cwd(),resolve(path)).split(sep)
    if (parts[0] === '.sdk' && parts.length === 2 && ['controller.mjs', 'game.mjs'].includes(parts[1])) continue
    if (!['client','assets'].includes(parts[0]) && parts.find(part => part !== '..') !== 'node_modules')
      throw Error('Browser imports must stay inside client/, assets/ or installed packages. Check ' + path)
  }
  const server = await build({ ...common, entryPoints:['server/challenge.ts'], globalName:'challenge', outfile:'private.js' })
  const files = { meta, js:client.outputFiles.find(f => f.path.endsWith('.js')).text,
    css:client.outputFiles.find(f => f.path.endsWith('.css'))?.text ?? '', server: server.outputFiles[0].text }
  if (Buffer.byteLength(JSON.stringify(files)) > 5*1024*1024) throw Error('The local bundle limit is 5 MB.')
  return files
}

export async function validate(files) {
  const seen = new Set()
  const run = (method,...args) => invoke(files.server,method,...args)
  for (let i=0; i<8; i++) {
    const key = seed()
    const round = await run('generate',key)
    if (!round || !Object.hasOwn(round,'publicData') || !Object.hasOwn(round,'privateState'))
      throw Error('generate() must return publicData and privateState.')
    const { publicData, privateState } = round
    if (JSON.stringify(round) !== JSON.stringify(await run('generate',key))) throw Error('Generate repeatable rounds using random().')
    seen.add(JSON.stringify(publicData))
    const pair = await run('examples',privateState)
    if (!pair || !Object.hasOwn(pair,'correct') || !Object.hasOwn(pair,'incorrect')) throw Error('examples() must return correct and incorrect answers.')
    for (const key of ['correct','incorrect']) {
      const trace = pair[key + 'Trace'] ?? { history: [], time: 0 }
      if (await run('verify',privateState,pair[key],trace) !== (key === 'correct')) throw Error('verify() failed the ' + key + ' example.')
    }
  }
  if (seen.size === 1) throw Error('All 8 public rounds were identical. Generate more variation.')
}

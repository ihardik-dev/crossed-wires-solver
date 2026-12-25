import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

export async function buildPlayer() {
  const result = await build({
    entryPoints:[fileURLToPath(new URL('./draw.worker.mjs', import.meta.url))],
    bundle:true, write:false, format:'iife', platform:'browser', target:'es2020',
    external:['fs','path','crypto'],
  })
  return result.outputFiles[0].contents
}

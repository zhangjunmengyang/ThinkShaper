import { cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { run } from '../plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs'
const demo = new URL('../.cache/demo/', import.meta.url)
cpSync(new URL('../examples/', import.meta.url), demo, { recursive: true, force: false })
const file = fileURLToPath(new URL('project.thinkshaper', demo))
const panel = await run('open', { file, session: 'demo' })
console.log('Demo canvas at', file)
console.log('Open this private link locally', panel.url)
console.log('To stop, run npm run demo:stop')

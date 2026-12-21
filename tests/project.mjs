import { after } from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { run } from '../plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs'
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'thinkshaper-test-'))
process.env.THINKSHAPER_STATE_DIR = path.join(root, 'private')
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }))
const options = (name) => {
  const dir = path.join(root, name)
  fs.mkdirSync(dir)
  return { file: path.join(dir, 'project.thinkshaper'), session: name }
}
const add = (node) => ({ op: 'add', node })
const update = (id, set) => ({ op: 'update', id, set })
const patch = (opts, etag, ...ops) => run('apply', { ...opts, patch: { etag, ops } })
const copyDemo = (file) => fs.cpSync('examples', path.dirname(file), { recursive: true })
export { root, run, options, add, update, patch, copyDemo }

import { project } from './project.mjs'
import { inventory } from './exchange.mjs'
import { check } from '../core/document.mjs'
function archive({ file, stamp }) {
  const store = project(file)
  const list = inventory(store)
  check(list.stamp === stamp && list.size <= list.limit && !list.missing.length, '请重新检查清单')
  const entries = Object.create(null)
  entries['ThinkShaper/project.thinkshaper'] = Buffer.from(
    JSON.stringify(store.read().doc, null, 2) + '\n',
  )
  for (const item of list.files) {
    const a = store.asset(item.id)
    check(item.tag === a.tag, '原件已更新')
    entries['ThinkShaper/' + item.path] = readFileSync(a.file)
  }
  check(inventory(store).stamp === stamp, '原件已更新')
  return adapters.archive(entries)
}
import { parentPort, workerData } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
import adapters from './formats.cjs'
try {
  const { file, bytes, ext, title, nodes, format } = workerData
  const result = workerData.bundle
    ? archive(workerData.bundle)
    : file || bytes
      ? adapters.convert(bytes || readFileSync(file), ext, title)
      : adapters.exportTree(nodes, format)
  parentPort.postMessage({ result })
} catch (e) {
  parentPort.postMessage({ error: e.message.slice(0, 320) })
}

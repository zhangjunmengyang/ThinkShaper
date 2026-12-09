import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFile, writeFile, mkdir, rename, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { configDir } from '../server/agent/model-config.mjs'

const source =
  process.argv[2] ||
  join(homedir(), 'Library', 'Application Support', 'Rightoo')
const root = join(source, 'providers', 'maas')
const read = async (path) => JSON.parse(await readFile(path, 'utf8'))
const incoming = await read(join(root, 'models.json'))
const settings = await read(join(root, 'settings.json'))
async function resolveCredential(value, allowBare = false) {
  const expression = /^\$(?:\{([A-Z_][A-Z_0-9]*)\}|([A-Z_][A-Z_0-9]*))$/.exec(
    value,
  )
  const ref =
    expression?.[1] ||
    expression?.[2] ||
    (allowBare && /^[A-Z_][A-Z_0-9]*$/.test(value) ? value : null)
  if (!ref) return value
  const secret =
    process.env[ref] ||
    (await readFile(join(source, 'secrets', ref), 'utf8')).trim()
  if (!secret) throw Error('找不到 Rightoo 凭据 ' + ref)
  return secret
}
for (const provider of Object.values(incoming.providers)) {
  provider.apiKey = await resolveCredential(provider.apiKey, true)
  for (const row of [provider, ...provider.models]) {
    for (const [key, value] of Object.entries(row.headers || {}))
      row.headers[key] = await resolveCredential(value)
  }
}
await mkdir(configDir, { recursive: true, mode: 0o700 })
const path = join(configDir, 'models.json')
const existing = await read(path).catch((e) => {
  if (e.code === 'ENOENT') return { providers: {} }
  throw e
})
const backup = Object.keys(existing.providers).some(
  (id) =>
    incoming.providers[id] &&
    JSON.stringify(existing.providers[id]) !==
      JSON.stringify(incoming.providers[id]),
)
if (backup)
  await writeFile(
    join(configDir, 'models.before-' + Date.now() + '.json'),
    JSON.stringify(existing),
    { mode: 0o600, flag: 'wx' },
  )
const merged = {
  ...existing,
  providers: { ...existing.providers, ...incoming.providers },
  thinkshaperDefaults: Object.fromEntries(
    ['defaultProvider', 'defaultModel', 'defaultThinkingLevel'].map((k) => [
      k,
      settings[k],
    ]),
  ),
}
const temp = path + '.' + randomUUID()
try {
  await writeFile(temp, JSON.stringify(merged, null, 2), {
    mode: 0o600,
    flag: 'wx',
  })
  await rename(temp, path)
} finally {
  await unlink(temp).catch(() => {})
}
console.log(
  '已迁移 ' +
    Object.keys(incoming.providers).length +
    ' 组网关、' +
    Object.values(incoming.providers).reduce((n, p) => n + p.models.length, 0) +
    ' 个模型。',
)

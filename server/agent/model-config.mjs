import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'

export const configDir =
  process.env.THINKSHAPER_CONFIG_DIR ||
  (process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Application Support', 'ThinkShaper')
    : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'thinkshaper'))

export async function readConfig(dir) {
  return readFile(join(dir, 'models.json'), 'utf8')
    .then(JSON.parse)
    .catch((error) => {
      if (error.code === 'ENOENT') return { providers: {} }
      throw Error('ThinkShaper 模型配置无法读取')
    })
}

// Both OpenCode and A2K use the same local model catalog and provider protocol.
export const formats = {
  'anthropic-messages': ['@ai-sdk/anthropic', '/v1/messages'],
  'google-generative-ai': ['@ai-sdk/google', '/models/'],
  'openai-completions': ['@ai-sdk/openai-compatible', '/chat/completions'],
  'openai-responses': ['@ai-sdk/openai', '/responses'],
}

function catalog(config) {
  const rows = []
  for (const [key, provider] of Object.entries(config.providers ?? {})) {
    for (const entry of provider.models ?? []) {
      if (typeof entry?.id !== 'string' || !entry.id) continue
      const api = entry.api || provider.api
      const base = entry.baseUrl || provider.baseUrl
      if (!Object.hasOwn(formats, api) || typeof base !== 'string' || !base) continue
      rows.push({
        id: key + '/' + entry.id,
        name: entry.name || entry.id,
        provider,
        entry,
        api,
        base: base.replace(/\/+$/, ''),
      })
    }
  }
  return rows
}

// Never resolve secrets when just listing names for the picker.
export async function listModels(dir = configDir) {
  const config = await readConfig(dir)
  const models = catalog(config).map(({ id, name }) => ({ id, name }))
  const defaults = config.thinkshaperDefaults || {}
  const preferred = defaults.defaultProvider + '/' + defaults.defaultModel
  return { models, defaultModel: models.find((m) => m.id === preferred)?.id || models[0]?.id }
}

function credential(value) {
  const name = /^\$\{?([A-Z_][A-Z_0-9]*)\}?$/.exec(value)?.[1]
  return name ? process.env[name] : value
}

function modelFor(row) {
  if (!row) throw Error('unsupported model')
  const { provider, entry, api, base, name } = row
  const headers = {}
  for (const [key, value] of Object.entries({ ...provider.headers, ...entry.headers })) {
    const resolved = credential(value)
    if (resolved != null) headers[key] = resolved
  }
  return { ...entry, api, base, name, key: credential(entry.apiKey || provider.apiKey || ''), headers }
}

export async function resolveModel(dir, id) {
  return modelFor(catalog(await readConfig(dir)).find((row) => row.id === id))
}

async function visionRow(dir) {
  return catalog(await readConfig(dir)).find((row) => row.entry.input?.includes('image'))
}

export async function hasVisionModel(dir = configDir) {
  return Boolean(await visionRow(dir))
}

export async function resolveVisionModel(dir = configDir) {
  const row = await visionRow(dir)
  if (!row) throw Error('请在 knowledge.json 配置视觉模型，或先添加支持图片的画布模型。')
  return { id: row.id, model: modelFor(row) }
}

export function modelHeaders(model) {
  const headers = { 'content-type': 'application/json', ...model.headers }
  if (model.api === 'anthropic-messages') {
    if (model.key) headers['x-api-key'] = model.key
    headers['anthropic-version'] = '2023-06-01'
  } else if (model.api === 'google-generative-ai') {
    if (model.key) headers['x-goog-api-key'] = model.key
  } else if (model.key) headers.authorization = 'Bearer ' + model.key
  return headers
}

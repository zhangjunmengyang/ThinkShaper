import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'

export const configDir =
  process.env.THINKSHAPER_CONFIG_DIR ||
  (process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Application Support', 'ThinkShaper')
    : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'thinkshaper'))

async function readConfig(dir) {
  return readFile(join(dir, 'models.json'), 'utf8')
    .then(JSON.parse)
    .catch((error) => {
      if (error.code === 'ENOENT') return { providers: {} }
      throw Error('ThinkShaper 模型配置无法读取')
    })
}

function configuredModels(config, resolve) {
  const models = []
  for (const [provider, definition] of Object.entries(config.providers)) {
    for (const entry of definition.models ?? []) {
      const model = resolve(provider, entry)
      if (model)
        models.push({
          id: provider + '/' + model.id,
          name: model.name ?? model.id,
          model,
        })
    }
  }
  const defaults = config.thinkshaperDefaults || {}
  const preferred =
    models.find(
      (m) => m.id === defaults.defaultProvider + '/' + defaults.defaultModel,
    ) || models[0]
  return {
    models,
    preferred,
    thinkingLevel: defaults.defaultThinkingLevel,
  }
}

// The picker only needs labels. Opening a board must not initialize providers
// or touch credentials before a user starts a model session.
export async function hasVisionModel(dir = configDir) {
  const config = await readConfig(dir)
  return Object.values(config.providers || {}).some(provider =>
    provider.models?.some(model => model.input?.includes('image')))
}
export async function listModels(dir = configDir) {
  const config = await readConfig(dir)
  const { models, preferred } = configuredModels(config, (_provider, entry) =>
    typeof entry?.id === 'string' && entry.id ? entry : undefined,
  )
  return {
    models: models.map(({ id, name }) => ({ id, name })),
    defaultModel: preferred?.id,
  }
}

export async function loadModels(dir = configDir) {
  const config = await readConfig(dir)
  const { ModelRuntime } = await import('@earendil-works/pi-coding-agent')
  const runtime = await ModelRuntime.create({
    modelsPath: join(dir, 'models.json'),
    authPath: join(dir, 'auth.json'),
    modelsStorePath: join(dir, 'models-store.json'),
    refreshOnCreate: false,
  })
  if (runtime.getError()) throw Error('模型配置不符合 Pi SDK 格式')
  return {
    runtime,
    ...configuredModels(config, (provider, entry) =>
      runtime.getModel(provider, entry.id),
    ),
  }
}

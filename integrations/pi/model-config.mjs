import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { ModelRuntime } from '@earendil-works/pi-coding-agent'

export const configDir =
  process.env.THINKSHAPER_CONFIG_DIR ||
  (process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Application Support', 'ThinkShaper')
    : join(homedir(), '.config', 'thinkshaper'))

export async function loadModels(dir = configDir) {
  const modelsPath = join(dir, 'models.json')
  const config = await readFile(modelsPath, 'utf8')
    .then(JSON.parse)
    .catch((error) => {
      if (error.code === 'ENOENT') return { providers: {} }
      throw Error('ThinkShaper 模型配置无法读取')
    })
  const runtime = await ModelRuntime.create({
    modelsPath,
    authPath: join(dir, 'auth.json'),
    modelsStorePath: join(dir, 'models-store.json'),
    refreshOnCreate: false,
  })
  if (runtime.getError()) throw Error('模型配置不符合 Pi SDK 格式')
  const models = []
  for (const [provider, definition] of Object.entries(config.providers)) {
    for (const entry of definition.models ?? []) {
      const model = runtime.getModel(provider, entry.id)
      if (model)
        models.push({ id: provider + '/' + model.id, name: model.name, model })
    }
  }
  const defaults = config.thinkshaperDefaults || {}
  const preferred =
    models.find(
      (m) => m.id === defaults.defaultProvider + '/' + defaults.defaultModel,
    ) || models[0]
  return {
    runtime,
    models,
    preferred,
    thinkingLevel: defaults.defaultThinkingLevel,
  }
}

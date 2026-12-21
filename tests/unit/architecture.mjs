import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { nodeKinds, validate } from '../../src/core/document.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const skill = 'plugins/thinkshaper/skills/thinkshaper'
const read = (file) => readFileSync(path.resolve(root, file), 'utf8')
const json = (file) => JSON.parse(read(file))

test('Imports respect the core, adapter and editor boundaries', () => {
  const src = path.join(root, 'src')
  const layers = {
    core: [],
    hosts: ['core'],
    cli: ['core'],
    editor: ['core', 'hosts'],
    formats: ['core'],
  }
  for (const file of readdirSync(src, { recursive: true })) {
    if (!/\.(mjs|tsx?)$/.test(file)) continue
    const layer = file.split(path.sep)[0]
    assert.ok(Object.hasOwn(layers, layer), file)
    const full = path.join(src, file)
    for (const { fileName: request } of ts.preProcessFile(read(full), true, true).importedFiles) {
      const label = file + ' imports ' + request
      if (!request.startsWith('.')) {
        assert.notEqual(layer, 'core', label)
        if (['hosts', 'editor'].includes(layer)) assert.ok(!request.startsWith('node:'), label)
        continue
      }
      const target = path
        .relative(src, path.resolve(path.dirname(full), request))
        .split(path.sep)[0]
      assert.ok(target === layer || layers[layer].includes(target), label)
    }
  }
})

test('The committed example, document model and published schema agree', () => {
  const kinds = json(skill + '/schema.json').properties.nodes.items.properties.kind.enum
  assert.deepEqual(new Set(kinds), new Set(nodeKinds))
  validate(json('examples/project.thinkshaper'))
})

test('CLI, Skill, plugin manifests and macOS helper share the release version', () => {
  const { version } = json('package.json')
  for (const file of [
    'package-lock.json',
    skill + '/package.json',
    'plugins/thinkshaper/plugin.json',
    'plugins/thinkshaper/.codex-plugin/plugin.json',
    'hosts/orca/orca-plugin.json',
  ]) {
    assert.equal(json(file).version, version, file)
  }
  assert.equal(
    read('hosts/mac/Info.plist').match(/CFBundleShortVersionString<\/key>\s*<string>([^<]+)/)?.[1],
    version,
  )
})

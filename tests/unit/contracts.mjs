import test from 'node:test'
import assert from 'node:assert/strict'
import Ajv from 'ajv/dist/2020.js'
import schema from '../../plugins/thinkshaper/skills/thinkshaper/schema.json' with { type: 'json' }
import { blank, change, validate } from '../../src/core/document.mjs'
import { diagramUploadExtensions, isDiagram, isDiagramUpload } from '../../src/core/outline.mjs'
import { merge } from '../../src/hosts/merge.ts'

function sample() {
  const doc = blank('示例')
  doc.nodes.push(
    { kind: 'note', id: 'a', parent: 'root', title: '甲', body: '' },
    {
      kind: 'note',
      id: 'b',
      parent: 'root',
      title: '乙',
      body: '',
      from: 'a',
      edgeLabel: '关系',
      x: 2,
      y: 3,
    },
  )
  return doc
}

test('schema and runtime agree on node shape, views and coordinates', () => {
  const check = new Ajv({ strict: false }).compile(schema)
  for (const [fields, valid] of [
    [{ x: 10, y: 0 }, true],
    [{ x: 10 }, false],
    [{ y: 0 }, false],
    [{ x: 10, y: null }, false],
    [{ x: null, y: null }, true],
    [{ view: 'map' }, true],
    [{ view: 'document' }, false],
    [{ kind: 'map', view: 'document' }, true],
    [{ kind: 'file' }, false],
    [{ kind: 'file', path: 'docs/readme.md', view: 'map' }, true],
  ]) {
    const doc = sample()
    Object.assign(doc.nodes[1], fields)
    assert.equal(check(doc), valid, JSON.stringify(fields))
    if (valid) assert.doesNotThrow(() => validate(doc))
    else assert.throws(() => validate(doc))
  }
})

test('the file picker, drag and conversion use the same diagram suffixes', () => {
  for (const suffix of ['.freemind', '.freeplane', '.json'])
    assert.ok(diagramUploadExtensions.includes(suffix))
  for (const suffix of diagramUploadExtensions) {
    const file = '目录/导图.v1' + suffix.toUpperCase()
    assert.ok(isDiagramUpload(file))
    assert.equal(isDiagram(file), suffix !== '.json')
  }
  assert.equal(isDiagramUpload('demo.mm.txt'), false)
  assert.equal(isDiagram(undefined), false)
})

test('Orca merges a disconnect and cleared coordinates with an independent edit', () => {
  const base = sample()
  const mine = change(base, [
    { op: 'disconnect', id: 'b', from: 'a' },
    { op: 'arrange', id: 'root' },
  ]).doc
  const outside = change(base, [{ op: 'update', id: 'b', set: { title: '新标题' } }]).doc
  const result = merge(base, outside, mine)
  assert.deepEqual(result.nodes[2], { ...mine.nodes[2], title: '新标题' })
  assert.equal(result.nodes.length, 3)
  assert.equal(outside.nodes[2].from, 'a')
})

test('Orca keeps the external connection and a conflict draft when a label changes during removal', () => {
  const base = sample()
  const mine = change(base, [{ op: 'disconnect', id: 'b', from: 'a' }]).doc
  const outside = change(base, [{ op: 'connect', id: 'b', from: 'a', label: '已改名' }]).doc
  const result = merge(base, outside, mine)
  assert.deepEqual(result.nodes[2], outside.nodes[2])
  assert.deepEqual(JSON.parse(result.nodes[3].body), mine.nodes[2])
})

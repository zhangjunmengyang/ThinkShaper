import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { project } from '../../src/cli/project.mjs'
import { root, run, options, add, update } from '../project.mjs'

test('outline source preserves raw Markdown, list markers, comments, CRLF, fences, undo and concurrent edits', async () => {
  const opts = options('source')
  const dir = path.dirname(opts.file),
    file = path.join(dir, 'example.md')
  const content =
    '\ufeff---\r\ntitle: 引用\r\n---\r\n# 目录\r\n\r\n## 问题\r\n\r\n- [x] 第一项\r\n  + **子项**\r\n\r\n```js\r\n# ignored\r\n- ignored\r\n```\r\n<!--\r\n# no\r\n-->\r\n\r\n## 结论\r\n\r\n原文 *不动*。\r\n'
  fs.writeFileSync(file, content)
  const store = project(opts.file, opts.session)
  store.init('测试')
  const apply = (ops, etag = store.snapshot().etag) => store.transact('apply', { etag, ops })
  apply([
    add({
      kind: 'file',
      path: 'example.md',
      title: '示例',
      id: 'doc',
      body: '索引摘要',
      view: 'map',
    }),
  ])
  const before = store.snapshot()
  assert.deepEqual(
    before.doc.nodes.slice(1).map((n) => n.title),
    ['目录', '问题', '第一项', '**子项**', '结论'],
  )
  const output = path.join(dir, 'source-copy.md')
  await run('export-map', { ...opts, id: 'doc', output })
  assert.equal(fs.readFileSync(output, 'utf8'), content)
  const leaf = before.doc.nodes[3]
  const v = apply([update(leaf.id, { title: '改名' })])
  assert.equal(fs.readFileSync(file, 'utf8'), content.replace('第一项', '改名'))
  assert.equal(store.branch(v.remap[leaf.id]).nodes[0].title, '改名')
  const folded = v.remap[leaf.id]
  const stamp = fs.statSync(file).mtimeMs
  apply([update(folded, { folded: true })])
  assert.equal(fs.statSync(file).mtimeMs, stamp)
  assert.equal(store.branch(folded).nodes[0].folded, true)
  await run('undo', { ...opts, etag: store.context().etag })
  await run('undo', { ...opts, etag: store.context().etag })
  assert.equal(fs.readFileSync(file, 'utf8'), content)
  await run('redo', { ...opts, etag: store.context().etag })
  assert.equal(fs.readFileSync(file, 'utf8'), content.replace('第一项', '改名'))
  const old = store.snapshot().etag
  fs.writeFileSync(file, '# 新版本\n- 保留')
  assert.throws(() => apply([update(folded, { title: '覆盖' })], old), /修改/)
  await assert.rejects(run('undo', { ...opts, etag: store.snapshot().etag }), /原件已有修改/)
  assert.equal(fs.readFileSync(file, 'utf8'), '# 新版本\n- 保留')
  const current = store.source('doc')
  assert.throws(
    () => apply([{ op: 'markdown', id: 'doc', text: 'bad', tag: 'old' }]),
    /原件已有修改/,
  )
  apply([{ op: 'markdown', id: 'doc', text: '# 写回\n- 可见', tag: current.tag }])
  assert.equal(store.branch('doc').nodes[1].title, '可见')
  assert.equal(store.read().doc.nodes.length, 2)
  assert.equal(store.read().doc.nodes[1].body, '索引摘要')
  assert.equal(store.read().doc.nodes[1].kind, 'file')
  assert(!fs.readFileSync(opts.file, 'utf8').includes('可见'))
  assert.throws(() => apply([{ op: 'externalize', id: 'doc', path: 'over.md' }]))
})

test('Mermaid, Markmap and native outline source carry hierarchy through an edit', async () => {
  const opts = options('dialects')
  const store = project(opts.file, opts.session)
  store.init('测试')
  const save = (ops) => store.transact('apply', { ops, etag: store.snapshot().etag })
  for (const [i, body] of [
    'mindmap\n  root((计划))\n    节点\n      子主题\n    其他\n',
    '```mermaid\nmindmap\n  计划\n    节点\n      子主题\n    其他\n```\n',
    '---\nmarkmap:\n  colorFreezeLevel: 2\n---\n# 计划\n## 节点\n- 子主题\n## 其他\n',
  ].entries()) {
    const id = 'a' + i
    save([add({ id, body, title: 'test', kind: 'note', view: 'map' })])
    const nodes = store.branch(id).nodes
    assert.deepEqual(
      nodes.map((x) => x.title),
      ['计划', '节点', '子主题', '其他'],
    )
    assert.equal(nodes[2].parent, nodes[1].id)
    save([update(nodes[1].id, { title: '标题修改' })])
    assert.equal(store.read().index.get(id).body, body.replace('节点', '标题修改'))
  }
  save([
    add({ kind: 'map', id: 'tree', title: '原生' }),
    add({ kind: 'topic', id: 'leaf', title: '旧', parent: 'tree' }),
  ])
  save([{ op: 'markdown', id: 'tree', text: '# 原生\n## 新\n\n正文\n### 子项\n' }])
  assert.equal(store.read().index.get('leaf').title, '新')
  assert.equal(store.branch('leaf').nodes[1].title, '子项')
  assert.match(store.source('tree').text, /正文/)
  const file = path.join(path.dirname(opts.file), '输出.md')
  for (const target of ['../file.md', '.git/file.md', 'unrelated.txt'])
    assert.throws(() => save([{ op: 'externalize', id: 'tree', path: target }]))
  save([{ op: 'externalize', id: 'tree', path: '输出.md' }])
  assert.equal(store.read().index.get('tree').kind, 'file')
  assert.equal(store.branch('tree').nodes.length, 3)
  assert.equal(fs.readFileSync(file, 'utf8'), store.source('tree').text)
  await run('undo', { ...opts, etag: store.snapshot().etag })
  assert(fs.existsSync(file))
  assert.throws(() => save([{ op: 'externalize', id: 'tree', path: '输出.md' }]), /已存在/)
})

test('lists in native notes stay attached, embedded titles follow the heading, and title-only exports retain text', () => {
  const opts = options('rich-notes'),
    store = project(opts.file, opts.session)
  store.init('测试')
  const save = (...ops) => store.transact('apply', { etag: store.snapshot().etag, ops })
  const note = '## 摘录\n- 摘要\n- 原文'
  save(
    add({ kind: 'map', id: 'map', title: '笔记', body: note }),
    add({ kind: 'topic', id: 'sub', parent: 'map', title: '测试', body: note }),
  )
  save({ op: 'markdown', id: 'map', text: store.source('map').text.replace('## 测试', '## 记录') })
  assert.deepEqual(
    store.branch('map').nodes.map((n) => [n.title, n.body]),
    [
      ['笔记', note],
      ['记录', note],
    ],
  )
  save(add({ kind: 'note', id: 'note', title: '原题', body: '# 原题\n- 想法', view: 'map' }))
  save(update('note', { title: '新标题' }))
  assert.equal(store.read().index.get('note').title, '新标题')
  save(add({ kind: 'note', id: 'title', title: '只有标题', body: '' }))
  save({ op: 'externalize', id: 'title', path: 'title.md' })
  assert.equal(store.source('title').text, '# 只有标题\n')
})

test('format adapters preserve topology, keep source files and reject unsafe XML or graphs', async () => {
  const opts = options('formats'),
    dir = path.dirname(opts.file)
  const store = project(opts.file, opts.session)
  store.init('导图')
  const { zipSync, strToU8 } = await import('fflate')
  const zip = (name, text) => zipSync({ [name]: strToU8(text) })
  const examples = {
    'new.xmind': zip(
      'content.json',
      JSON.stringify([
        {
          rootTopic: {
            title: '根',
            notes: { plain: { content: '备注' } },
            children: { attached: [{ title: '分支' }] },
          },
        },
      ]),
    ),
    'old.xmind': zip(
      'content.xml',
      '<xmap-content><sheet><topic><title>根</title><children><topics type="attached"><topic><title>分支</title></topic></topics></children></topic></sheet></xmap-content>',
    ),
    'freeplane.mm':
      '<map><node TEXT="根"><node><richcontent TYPE="NODE"><html><p>分支</p></html></richcontent></node></node></map>',
    'outline.opml': '<opml><body><outline text="根"><outline text="分支"/></outline></body></opml>',
    'idea.itmz': zip(
      'mapdata.xml',
      '<iThoughts><topics><topic text="根"><topic text="分支"/></topic></topics></iThoughts>',
    ),
    'topics.mmap': zip(
      'Document.xml',
      '<ap:Map xmlns:ap="topic"><ap:OneTopic><ap:Topic><ap:Text PlainText="根"/><ap:SubTopics><ap:Topic><ap:Text PlainText="分支"/></ap:Topic></ap:SubTopics></ap:Topic></ap:OneTopic></ap:Map>',
    ),
    'mind.km': JSON.stringify({
      root: { data: { text: '根' }, children: [{ data: { text: '分支' } }] },
    }),
    'simple.smm': JSON.stringify({ data: { text: '根' }, children: [{ data: { text: '分支' } }] }),
    'tree.drawio':
      '<mxfile><diagram><mxGraphModel><root><mxCell id="a" vertex="1" value="根"/><mxCell id="b" vertex="1" value="分支"/><mxCell edge="1" source="a" target="b"/></root></mxGraphModel></diagram></mxfile>',
    'classic.mindnode': zip(
      'contents.xml',
      '<plist><dict><key>canvas</key><dict><key>mindMaps</key><array><dict><key>mainNode</key><dict><key>title</key><string>根</string><key>subnodes</key><array><dict><key>title</key><string>分支</string></dict></array></dict></dict></array></dict></dict></plist>',
    ),
  }
  for (const [input, bytes] of Object.entries(examples)) {
    fs.writeFileSync(path.join(dir, input), bytes)
    const preview = await run('preview-map', { ...opts, input })
    assert.equal(preview.title, '根', input)
    assert.deepEqual(preview.sample, ['分支'], input)
  }
  const saved = await run('import-map', {
    ...opts,
    input: 'new.xmind',
    etag: store.snapshot().etag,
  })
  assert.equal(store.read().index.get(saved.id).source, 'new.xmind')
  assert.deepEqual(fs.readFileSync(path.join(dir, 'new.xmind')), Buffer.from(examples['new.xmind']))
  for (const format of ['xmind', 'opml', 'mm', 'md', 'mmd']) {
    const input = 'export.' + format,
      output = path.join(dir, input)
    await run('export-map', { ...opts, id: saved.id, output })
    const result = await run('import-map', { ...opts, input, etag: store.snapshot().etag })
    assert.equal(result.count, 2, format)
    assert.equal(result.title, '根')
    assert.deepEqual(result.sample, ['分支'])
    if (format !== 'mmd') assert.equal(store.branch(result.id).nodes[0].body, '备注')
    await assert.rejects(run('export-map', { ...opts, id: saved.id, output }), /EEXIST/)
  }
  for (const [input, bytes] of Object.entries({
    'unsafe.mm': '<!DOCTYPE map [<!ENTITY e "x">]><map><node TEXT="&e;"/></map>',
    'cycle.drawio':
      '<mxGraphModel><root><mxCell id="a" vertex="1"/><mxCell edge="1" source="a" target="a"/></root></mxGraphModel>',
    'bad.xmind': zip('other.xml', 'invalid'),
  })) {
    fs.writeFileSync(path.join(dir, input), bytes)
    await assert.rejects(run('preview-map', { ...opts, input }))
  }
})

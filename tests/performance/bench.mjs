import { chromium } from '@playwright/test'
import { strict as assert } from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { run } from '../../plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs'
import { blank } from '../../src/core/document.mjs'
import { project } from '../../src/cli/project.mjs'
import { parseOutline } from '../../src/core/outline.mjs'
import { arrange, treeLayout } from '../../src/editor/canvas/layout.ts'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'thinkshaper-bench-'))
process.env.THINKSHAPER_STATE_DIR = path.join(root, 'state')
const browser = await chromium.launch({ channel: process.env.THINKSHAPER_CHROME || 'chrome' })
const now = () => performance.now()
const round = (n) => Math.round(n * 10) / 10
const pause = () => new Promise((r) => setTimeout(r, 5))
const file = path.join(root, 'project.thinkshaper')
const opts = { file, session: 'bench' }
const stats = []
let tree, linkedTree, flights
const report = () =>
  console.log(
    JSON.stringify(
      {
        cpu: os.cpus()[0].model,
        node: process.version,
        browser: browser.version(),
        viewport: [1440, 900],
        stats,
        tree,
        linkedTree,
        flights,
      },
      null,
      2,
    ),
  )
async function sample(count) {
  const doc = blank('性能测试')
  for (let i = 0; i < count; i++)
    doc.nodes.push({
      id: 'n' + i,
      kind: 'note',
      parent: 'root',
      title: '项目材料 ' + i,
      body: '测量画布平移、缩放和选择响应。',
      x: 340 + (i % 100) * 358,
      y: -320 + Math.floor(i / 100) * 152,
    })
  const raw = JSON.stringify(doc, null, 2) + '\n'
  fs.writeFileSync(file, raw)
  const start = now()
  project(file).read()
  const read = round(now() - start)
  const a = now()
  arrange(doc.nodes[0], doc.nodes.slice(1), new Map())
  const layout = round(now() - a)
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const cold = now()
  const { url, etag } = await run('open', opts)
  const launch = round(now() - cold)
  await p.goto(url)
  await p.waitForSelector('.world .paper', { timeout: 5000 })
  const first = await p.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    return performance.now()
  })
  const opened = round(now() - cold)
  await p.waitForTimeout(250)
  const timing = await p.evaluate(async () => {
    const el = document.querySelector('.spatial')
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())))
    let max = 0
    async function exercise(zoom) {
      const intervals = []
      let prev = await frame()
      for (let i = 0; i < 120; i++) {
        el.dispatchEvent(
          new WheelEvent('wheel', {
            bubbles: true,
            cancelable: true,
            deltaX: zoom ? 0 : i < 60 ? 22 : -22,
            deltaY: zoom ? (i < 60 ? 1.1 : -1.1) : 0,
            ctrlKey: zoom,
            clientX: 630,
            clientY: 412,
          }),
        )
        const t = await frame()
        intervals.push(t - prev)
        prev = t
        max = Math.max(max, document.querySelectorAll('.paper').length)
      }
      intervals.sort((a, b) => a - b)
      return { p50: intervals[59], p95: intervals[113], max: intervals.at(-1) }
    }
    return { pan: await exercise(false), zoom: await exercise(true), max }
  })
  const target = await p.locator('[data-id="n101"]').boundingBox()
  assert(target)
  const click = now()
  await p.mouse.click(target.x + 50, target.y + 40)
  const store = project(file, opts.session)
  while (store.panel()?.selected[0] !== 'n101' && now() - click < 2000) await pause()
  const selection = round(now() - click)
  assert.equal(store.panel()?.selected[0], 'n101')
  assert.equal(fs.readFileSync(file, 'utf8'), raw)
  const q = now()
  const ctx = await run('context', opts)
  const context = round(now() - q)
  assert.equal(ctx.selected[0].id, 'n101')
  await p.evaluate(() => {
    window.onChange = new Promise((resolve) => {
      const obs = new MutationObserver(() => {
        if (document.querySelector('[data-id="n101"] .snippet')?.textContent === '局部修改') {
          obs.disconnect()
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))
        }
      })
      obs.observe(document.querySelector('.world'), {
        subtree: true,
        childList: true,
        characterData: true,
      })
    })
  })
  const t = now()
  await run('apply', {
    ...opts,
    patch: { etag, ops: [{ op: 'update', id: 'n101', set: { body: '局部修改' } }] },
  })
  const write = round(now() - t)
  assert.equal(
    await p.evaluate(() =>
      Promise.race([window.onChange, new Promise((r) => setTimeout(() => r(false), 3500))]),
    ),
    true,
  )
  const refresh = round(now() - t)
  await p.setViewportSize({ width: 582, height: 765 })
  await p.waitForSelector('.spatial .paper')
  await p.waitForTimeout(120)
  const narrow = await p.evaluate(async () => {
    const el = document.querySelector('.spatial')
    const times = []
    for (let i = 0; i < 80; i++) {
      const t = performance.now()
      el.dispatchEvent(
        new WheelEvent('wheel', {
          cancelable: true,
          deltaX: i < 40 ? 20 : -20,
          deltaY: i < 40 ? 10 : -10,
        }),
      )
      await new Promise((r) => requestAnimationFrame(r))
      times.push(performance.now() - t)
    }
    return {
      p95: times.sort((a, b) => a - b)[75],
      mounted: document.querySelectorAll('.paper').length,
    }
  })
  assert(narrow.mounted > 0, 'No cards in the sidebar')
  await p.getByTitle('适应画布').click()
  await p.locator('.spatial canvas').waitFor({ timeout: 3000 })
  await p.close()
  await run('stop', opts)
  assert.deepEqual(errors, [])
  const rounded = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, round(v)]))
  stats.push({
    count,
    kib: Math.round(Buffer.byteLength(raw) / 1024),
    read,
    layout,
    launch,
    first: round(first),
    opened,
    pan: rounded(timing.pan),
    zoom: rounded(timing.zoom),
    maxCards: timing.max,
    selection,
    context,
    write,
    refresh,
    narrow: rounded(narrow),
  })
}
async function sampleTree(linked = false) {
  const doc = blank('一万条分支')
  const root = { id: 'tree', kind: 'map', parent: 'root', title: '设计记录', body: '' }
  doc.nodes.push(root)
  for (let i = 0; i < 100; i++) {
    const id = 'group' + i
    doc.nodes.push({ id, parent: 'tree', kind: 'topic', title: '设计阶段 ' + i, body: '' })
    for (let j = 0; j < 99; j++)
      doc.nodes.push({
        id: id + '-' + j,
        parent: id,
        kind: 'topic',
        title: '讨论分支 ' + j,
        body: '',
      })
  }
  const groups = Map.groupBy(doc.nodes, (n) => n.parent)
  const start = now()
  const graph = treeLayout(root, groups)
  const layout = round(now() - start)
  assert.equal(graph.byId.size, 10001)
  const details = {}
  let leaf = 'group0-3'
  const source = path.join(path.dirname(file), 'outline.md')
  if (linked) {
    const ref = { ...root, kind: 'file', path: 'outline.md', view: 'map' }
    const text = doc.nodes
      .slice(1)
      .map((n) => (n === root ? '# ' : n.parent === 'tree' ? '## ' : '- ') + n.title + '\n')
      .join('')
    fs.writeFileSync(source, text)
    details.sourceBytes = Buffer.byteLength(text)
    const started = now()
    const outline = parseOutline(ref, text)
    details.parse = round(now() - started)
    assert.equal(outline.nodes.length, 10001)
    leaf = outline.nodes[5].id
    doc.nodes = [doc.nodes[0], ref]
  }
  const raw = JSON.stringify(doc)
  fs.writeFileSync(file, raw)
  const p = await browser.newPage({ viewport: { width: 766, height: 760 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const launch = now()
  const { url } = await run('open', opts)
  await p.goto(url)
  await p.locator('[data-branch="' + leaf + '"]').waitFor({ timeout: 4000 })
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const opened = round(now() - launch)
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Performance.enable')
  const metrics = async () =>
    Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]),
    )
  await p.waitForTimeout(200)
  const before = await metrics()
  const motion = await p.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())))
    const world = document.querySelector('.world'),
      el = document.querySelector('.spatial')
    const original = new DOMMatrixReadOnly(getComputedStyle(world).transform)
    let mounted = 0
    async function move(pinch) {
      const intervals = []
      let steps = 0
      let prev = await frame()
      for (let i = 0; i < 120; i++) {
        const initial = world.style.transform
        el.dispatchEvent(
          new WheelEvent('wheel', {
            cancelable: true,
            deltaY: (i < 60 ? 1 : -1) * (pinch ? -1.45 : 58),
            ctrlKey: pinch,
            clientX: 430,
            clientY: 270,
          }),
        )
        const time = await frame()
        intervals.push(time - prev)
        prev = time
        if (world.style.transform !== initial) steps++
        mounted = Math.max(mounted, world.querySelectorAll('.branch').length)
      }
      intervals.sort((a, b) => a - b)
      return { steps, p95: intervals[113], max: intervals.at(-1) }
    }
    const pan = await move(false),
      zoom = await move(true)
    const end = new DOMMatrixReadOnly(getComputedStyle(world).transform)
    return {
      pan,
      zoom,
      mounted,
      error: Math.max(
        Math.abs(original.e - end.e),
        Math.abs(original.f - end.f),
        Math.abs(original.a - end.a),
      ),
    }
  })
  const after = await metrics()
  const perFrame = (name) => round(((after[name] - before[name]) * 1000) / 240)
  await p.locator('[data-branch="' + leaf + '"] .branch-name').click()
  const input = await p.evaluate(async () => {
    const start = performance.now()
    document.activeElement.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    )
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    if (!document.activeElement.matches('.branch input')) throw Error('No focused inline input')
    return performance.now() - start
  })
  await p.keyboard.press('Escape')
  assert.equal(fs.readFileSync(file, 'utf8'), raw)
  if (linked) {
    await p.keyboard.press('F2')
    await p.getByLabel('分支标题').fill('修改万分支文件')
    const editStart = now()
    await p.keyboard.press('Enter')
    await p.getByRole('button', { name: '修改万分支文件', exact: true }).waitFor({ timeout: 2400 })
    details.rename = round(now() - editStart)
    assert(fs.readFileSync(source, 'utf8').includes('- 修改万分支文件'))
    details.indexBytes = fs.statSync(file).size
    assert(details.indexBytes < 1024)
  }
  await p.close()
  await run('stop', opts)
  assert.deepEqual(errors, [])
  assert(motion.pan.steps === 120 && motion.zoom.steps === 120 && motion.error < 0.1)
  return {
    ...details,
    count: 10000,
    viewport: [766, 760],
    layout,
    opened,
    input: round(input),
    mounted: motion.mounted,
    panP95: round(motion.pan.p95),
    zoomP95: round(motion.zoom.p95),
    panMax: round(motion.pan.max),
    zoomMax: round(motion.zoom.max),
    scriptPerFrame: perFrame('ScriptDuration'),
    layoutPerFrame: perFrame('LayoutDuration'),
    taskPerFrame: perFrame('TaskDuration'),
  }
}
async function sampleFlight() {
  const doc = blank('Mixed cards')
  const dir = path.dirname(file)
  fs.copyFileSync('examples/curve.html', path.join(dir, 'page.html'))
  fs.copyFileSync('public/icon.svg', path.join(dir, 'icon.svg'))
  fs.copyFileSync('examples/docs/agent-canvas.md', path.join(dir, 'notes.md'))
  fs.writeFileSync(
    path.join(dir, 'long.md'),
    Array.from({ length: 10000 }, (_, i) => '## Title ' + (i + 1)).join('\n'),
  )
  for (const [i, name] of ['notes.md', 'page.html', 'icon.svg', null, 'long.md'].entries()) {
    doc.nodes.push({
      id: 'card' + i,
      title: name || 'Embedded',
      parent: 'root',
      kind: name ? 'file' : 'note',
      path: name || undefined,
      body: name ? '' : '## Heading\n\n' + 'Text on the page.\n\n'.repeat(40),
      x: (i % 2) * 476,
      y: Math.floor(i / 2) * 332,
    })
  }
  fs.writeFileSync(file, JSON.stringify(doc))
  const { url } = await run('open', opts)
  const p = await browser.newPage({ viewport: { width: 766, height: 760 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(url)
  await p.waitForSelector('iframe')
  await p.getByTitle('浏览网页').click()
  await p.waitForSelector('.live-reader[data-phase=open]')
  const slider = p.frameLocator('iframe').locator('input')
  await slider.press('Home')
  await slider.press('Escape')
  await p.waitForSelector('.live-reader[popover]', { state: 'detached' })
  await p.waitForTimeout(250)
  const result = await p.evaluate(async () => {
    const world = document.querySelector('.world')
    const original = world.style.transform
    const result = {}
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    const open = 'dialog.reader[open],.live-reader[popover]'
    for (const [i, kind] of ['Markdown', 'HTML', 'image', 'embedded', '10000 lines'].entries()) {
      const card = document.querySelector('[data-id="card' + i + '"]')
      const times = []
      let t = await frame()
      const start = t
      card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      let closing = false,
        firstText = 0
      for (;;) {
        const next = await frame()
        times.push(next - t)
        t = next
        if (t - start > 2600) throw Error('Did not finish ' + kind)
        const reader = document.querySelector(open)
        if (kind === '10000 lines' && !firstText && reader?.querySelector('h2'))
          firstText = t - start
        if (closing && !reader) break
        if (!closing && reader?.dataset.phase === 'open') {
          closing = true
          reader.querySelector('button').click()
        }
      }
      if (world.style.transform !== original || world.style.scale || world.style.translate)
        throw Error('Camera moved after ' + kind)
      times.sort((a, b) => a - b)
      if (kind === '10000 lines' && (!firstText || firstText > 250))
        throw Error('Reading first section took ' + firstText + ' ms')
      result[kind] = {
        firstText: firstText ? +firstText.toFixed(1) : undefined,
        frames: times.length,
        p95: +times[Math.floor(times.length * 0.95)].toFixed(1),
        max: +times.at(-1).toFixed(1),
      }
      await frame()
    }
    return result
  })
  assert.equal(await p.frameLocator('iframe').locator('input').inputValue(), '0')
  assert.deepEqual(errors, [])
  await p.close()
  return result
}
try {
  for (const count of [1000, 10000]) await sample(count)
  tree = await sampleTree()
  linkedTree = await sampleTree(true)
  flights = await sampleFlight()
  report()
  for (const [kind, measure] of Object.entries(flights))
    assert(measure.frames >= 30 && measure.p95 < 20, kind + ' zoom responsiveness exceeded budget')
  for (const t of [tree, linkedTree])
    assert(
      t.mounted < 100 && t.input < 100 && Math.max(t.panP95, t.zoomP95) < 20,
      'Tree responsiveness exceeded budget',
    )
  assert(
    linkedTree.opened < 500 && linkedTree.rename < 350,
    'Linked Markdown opening or saving exceeded budget',
  )
  for (const row of stats) {
    assert(
      row.opened < 500 && row.selection < 75 && row.write < 150 && row.refresh < 250,
      'Opening, click or write latency exceeded budget',
    )
    assert(row.maxCards <= 140 && row.narrow.mounted < 30, 'Too many cards mounted')
    assert(Math.max(row.pan.p95, row.zoom.p95, row.narrow.p95) < 20, 'Frame p95 exceeded budget')
  }
} finally {
  await run('stop', opts)
  await browser.close()
  fs.rmSync(root, { recursive: true, force: true })
}

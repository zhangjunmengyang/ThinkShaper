import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { project } from '../../src/cli/project.mjs'
import { root, run, options, add, patch, copyDemo } from '../project.mjs'
import { page, waitForCamera, cameraState, expect } from './setup.mjs'

test('direct wire drag across a preview, hit area, label editing and undo', async (t) => {
  const opts = options('wiring')
  copyDemo(opts.file)
  const p = await page(752, 739)
  const { url } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  const store = project(opts.file, opts.session)
  const at = () => store.read().index.get('experiment')
  await p.goto(url)
  const port = p.getByRole('button', { name: '从此卡片连线' })
  const origin = p.locator('[data-id="plan"]')
  await expect(origin).toBeVisible()
  await waitForCamera(p)
  await origin.locator('strong').click()
  await expect(port).toBeVisible()
  const a = await port.boundingBox(),
    b = await p.locator('[data-id="experiment"] .resource').boundingBox()
  const start = async () => {
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
    await p.mouse.down()
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 })
    await expect(p.locator('.wire-target')).toHaveAttribute('data-id', 'experiment')
    await expect(p.locator('.wire-draft path')).toHaveAttribute('d', /^M/)
  }
  await start()
  await p.keyboard.press('Escape')
  await p.mouse.up()
  assert.equal(at().links, undefined)
  await start()
  await p.mouse.up()
  const wire = p.getByRole('button', { name: /连线 首版计划 → 交互实验/ })
  await expect(wire).toHaveAttribute('aria-pressed', 'true')
  assert.equal(at().from, 'core')
  assert.equal(at().links[0].from, 'plan')
  await p.keyboard.press('Escape')
  await expect(p.locator('.wire-tools')).toHaveCount(0)
  const mid = await wire.locator('path').evaluate((el) => {
    const pt = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM())
    return [pt.x, pt.y]
  })
  await p.mouse.dblclick(mid[0], mid[1] + 4)
  const name = p.getByLabel('连线名称', { exact: true })
  await expect(name).toBeFocused()
  await name.fill('验证范围')
  await name.press('Enter')
  await expect(wire.locator('text')).toHaveText('验证范围')
  await wire.locator('text').click()
  await expect(p.getByTitle('断开连线')).toBeVisible()
  await expect.poll(() => store.context().edge?.label).toBe('验证范围')
  const context = await run('context', opts)
  assert.equal(context.edge.from, 'plan')
  assert.equal(context.edge.id, 'experiment')
  assert.equal(context.edge.source.title, '首版计划')
  assert.equal(context.edge.target.path, 'curve.html')
  assert.deepEqual(context.selected, [])
  await p.keyboard.press('Backspace')
  await expect(wire).toHaveCount(0)
  assert.equal(at().from, 'core')
  assert.equal(store.read().index.get('plan').title, '首版计划')
  assert.equal(store.context().edge, undefined)
  await p.keyboard.press('Control+z')
  await expect(wire.locator('text')).toHaveText('验证范围')
  await wire.focus()
  await p.keyboard.press('Enter')
  await expect(name).toHaveValue('验证范围')
  await name.fill('临时')
  await expect.poll(() => store.context().editing).toBe(true)
  assert.equal(store.context().edge.label, '验证范围')
  await name.press('Escape')
  await expect(name).toHaveCount(0)
  assert.equal(at().links[0].label, '验证范围')
  await origin.locator('strong').click()
  await port.click()
  await expect(p.getByText('点击目标卡片连线 · Esc 取消')).toBeVisible()
  await p.locator('[data-id=experiment] .resource').click()
  await expect(wire).toHaveAttribute('aria-pressed', 'true')
  assert.equal(at().links.length, 1)
  assert.equal(at().links[0].label, '验证范围')
  await p.getByTitle('断开连线').click()
  await expect(wire).toHaveCount(0)
})

test('snap guides, temporary bypass and independent opposite connections', async (t) => {
  const opts = options('guides')
  const p = await page(1020, 724)
  const { url, etag } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  const store = project(opts.file, opts.session)
  await patch(
    opts,
    etag,
    add({ id: 'a', title: '方案', x: 0, y: 0 }),
    add({ id: 'b', title: '验证', x: 500, y: 90 }),
    { op: 'connect', from: 'a', id: 'b', label: '验证方式' },
    { op: 'connect', from: 'b', id: 'a', label: '修订依据' },
  )
  await p.goto(url)
  const b = p.locator('[data-id=b]')
  await expect(b).toBeVisible()
  await waitForCamera(p)
  const { z } = await cameraState(p)
  const drag = async (bypass) => {
    const box = await b.boundingBox()
    const target = await p.locator('[data-id=a]').boundingBox()
    const x = box.x + 40,
      y = box.y + 30
    if (bypass) await p.keyboard.down('Alt')
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x - 24, y + (target.y - box.y) + 3, { steps: 8 })
    await expect(p.locator('.snap-guide')).toHaveCount(bypass ? 0 : 1)
    await p.mouse.up()
    if (bypass) await p.keyboard.up('Alt')
    await expect(p.locator('.snap-guide')).toHaveCount(0)
  }
  await drag(false)
  await expect.poll(() => store.read().index.get('b').y).toBe(0)
  await expect
    .poll(async () =>
      Math.abs((await b.boundingBox()).y - (await p.locator('[data-id=a]').boundingBox()).y),
    )
    .toBeLessThan(0.1)
  const forward = p.getByRole('button', { name: /连线 方案 → 验证/ }),
    reverse = p.getByRole('button', { name: /连线 验证 → 方案/ })
  const midpoints = await p.locator('.wire path').evaluateAll((paths) =>
    paths.map((el) => {
      const pt = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM())
      return [pt.x, pt.y]
    }),
  )
  assert(Math.abs(midpoints[0][1] - midpoints[1][1]) >= 18 * z)
  for (const [x, y] of midpoints) {
    await p.mouse.click(x, y)
    await expect(p.locator('.wire.current')).toHaveCount(1)
    const title = await p.locator('.wire.current text').textContent()
    await expect.poll(() => store.context().edge?.label).toBe(title)
  }
  await reverse.locator('text').click()
  await p.keyboard.press('Delete')
  await expect(reverse).toHaveCount(0)
  await expect(forward).toBeVisible()
  await expect.poll(() => store.context().edge).toBe(undefined)
  await drag(true)
  await expect.poll(() => store.read().index.get('b').y).toBeGreaterThan(0)
  assert(store.read().index.get('b').y < 5)
  // The live page can still report its selection after the drag is saved.
  // Keep synthetic panel messages on a separate session for the same file.
  const probe = project(opts.file, 'edge-probe')
  probe.panel({
    page: 'root',
    selected: [],
    edge: { from: 'a', id: 'b', label: '伪造' },
    etag: probe.display().etag,
  })
  assert.equal(probe.context().edge.label, '验证方式')
  assert.equal(probe.context({ page: 'other' }).edge, undefined)
  probe.panel({ page: 'root', selected: [], edge: { from: 'a', id: 'b' }, etag: 'stale' })
  assert.equal(probe.context().edge, undefined)
})

test('multi-card align, distribute mixed widths, focus and arrow-key transaction', async (t) => {
  const opts = options('spacing')
  const p = await page(1320, 812)
  const { url, etag } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  const store = project(opts.file, opts.session)
  const at = (id) => store.read().index.get(id)
  fs.writeFileSync(path.join(path.dirname(opts.file), 'guide.md'), '# 参考')
  await patch(
    opts,
    etag,
    add({ id: 'a', title: '甲', x: 0, y: 120 }),
    add({ id: 'b', title: '乙', kind: 'file', path: 'guide.md', x: 370, y: 0 }),
    add({ id: 'c', title: '丙', x: 876, y: 40 }),
  )
  await p.goto(url)
  await expect(p.locator('.paper')).toHaveCount(3)
  await waitForCamera(p)
  const press = (k) => p.keyboard.press(k)
  const align = async (title) => {
    await p.getByTitle('对齐与分布').click()
    await p.getByRole('menuitem', { name: title }).click()
  }
  await press('Control+a')
  await expect(p.locator('.paper.chosen')).toHaveCount(3)
  await align('顶端对齐')
  await expect.poll(() => at('a').y).toBe(0)
  assert.equal(at('c').y, 0)
  // The next gesture can arrive after the disk write but before the host
  // acknowledges it. Keep the response in flight until the keys are up.
  const acknowledgment = Promise.withResolvers()
  await p.route(
    '**/apply',
    async (route) => {
      const response = await route.fetch()
      await acknowledgment.promise
      await route.fulfill({ response })
    },
    { times: 1 },
  )
  t.after(() => acknowledgment.resolve())
  await align('水平等间距')
  await expect.poll(() => at('b').x).toBe(390)
  assert.equal(at('c').x, 876)
  const v = store.read().doc.revision
  await p.keyboard.down('Shift')
  await p.keyboard.down('ArrowRight')
  await p.keyboard.down('ArrowRight')
  await p.keyboard.down('ArrowRight')
  await p.keyboard.up('ArrowRight')
  await p.keyboard.up('Shift')
  acknowledgment.resolve()
  await expect.poll(() => at('a').x).toBe(30)
  assert.equal(at('b').x, 420)
  assert.equal(at('c').x, 906)
  assert.equal(store.read().doc.revision, v + 1)
  await press('Control+z')
  await expect.poll(() => at('a').x).toBe(0)
  assert.equal(at('b').x, 390)
  await p.locator('[data-id=c] strong').click({ modifiers: ['Shift'] })
  await expect(p.locator('.paper.chosen')).toHaveCount(2)
  await waitForCamera(p)
  const camera = await cameraState(p)
  await press('Shift+2')
  await waitForCamera(p)
  assert((await cameraState(p)).z > camera.z)
  await press('Escape')
  await waitForCamera(p)
  assert.deepEqual(await cameraState(p), camera)
  await expect(p.locator('.paper.chosen')).toHaveCount(2)
  await p.setViewportSize({ width: 366, height: 735 })
  await p.getByTitle('对齐与分布').click()
  await expect(p.getByRole('menuitem', { name: '右对齐' })).toBeInViewport()
  await expect(p.getByRole('menuitem', { name: '水平等间距' })).toHaveCount(0)
  await press('Escape')
  await expect(p.locator('.context-menu')).toHaveCount(0)
})

test('card copies preserve subtrees, internal links and original Markdown references', async (t) => {
  const opts = options('copies')
  const p = await page(1180, 790)
  const { url, etag } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  const store = project(opts.file, opts.session)
  const md = path.join(path.dirname(opts.file), 'notes.md')
  const body = '# 源文件\n\n- 分支 A\n- 分支 B\n'
  fs.writeFileSync(md, body)
  await patch(
    opts,
    etag,
    add({ id: 'a', title: '子画布', kind: 'board', x: 0, y: 0 }),
    add({
      id: 'b',
      title: '引用文件',
      kind: 'file',
      path: 'notes.md',
      view: 'map',
      x: 438,
      y: 0,
      from: 'a',
      edgeLabel: '记录',
    }),
    add({ id: 'c', title: '不复制', x: 0, y: 256 }),
    add({ id: 'nested', kind: 'map', title: '子图', parent: 'a' }),
    add({ id: 'leaf', kind: 'topic', title: '子项', parent: 'nested' }),
    { op: 'connect', from: 'c', id: 'a', label: '外部' },
    { op: 'connect', from: 'b', id: 'a', label: '反向' },
  )
  await p.goto(url)
  await expect(p.locator('.tree')).toHaveCount(1)
  await waitForCamera(p)
  await p.locator('[data-id=a] strong').click()
  await p.locator('[data-id=b] .central .branch-name').click({ modifiers: ['Shift'] })
  await expect(p.getByText('已选 2 项', { exact: true })).toBeVisible()
  await p.keyboard.press('Control+d')
  await expect(p.locator('.tree')).toHaveCount(2)
  const nodes = store.read().doc.nodes
  assert.equal(nodes.length, 10)
  const [a, b, tree, leaf] = nodes.slice(-4)
  assert.equal(a.from, undefined)
  assert.equal(a.links[0].from, b.id)
  assert.equal(a.links[0].label, '反向')
  assert.equal(b.from, a.id)
  assert.equal(b.path, 'notes.md')
  assert.equal(b.kind, 'file')
  assert.equal(b.view, 'map')
  assert.equal(b.edgeLabel, '记录')
  assert.equal(tree.parent, a.id)
  assert.equal(leaf.parent, tree.id)
  assert.equal(a.x, 32)
  assert.equal(b.x, 470)
  assert.equal(fs.readFileSync(md, 'utf8'), body)
  await expect.poll(() => store.panel()?.selected).toEqual([a.id, b.id])
  await p.keyboard.press('Control+z')
  await expect(p.locator('.tree')).toHaveCount(1)
  assert.equal(store.read().doc.nodes.length, 6)
  assert.equal(fs.readFileSync(md, 'utf8'), body)
})

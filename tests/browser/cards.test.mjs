import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { project } from '../../src/cli/project.mjs'
import { root, run, options, add, patch, copyDemo } from '../project.mjs'
import { blank, validate } from '../../src/core/document.mjs'
import { browser, page, inlineText, waitForCamera, cameraState, expect } from './setup.mjs'

test('spatial gestures, HTML isolation and stable slider, search and file references', async (t) => {
  const opts = options('spatial')
  copyDemo(opts.file)
  const { url } = await run('open', opts)
  const p = await page()
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  const store = project(opts.file, opts.session)
  await p.goto(url)
  const frame = p.frameLocator('iframe')
  await expect(frame.locator('output')).toHaveText('0.72')
  await p.getByTitle('浏览网页').click()
  await p.waitForSelector('.live-reader[data-phase=open]')
  await frame.locator('input').press('ArrowRight')
  await expect(frame.locator('output')).toHaveText('0.73')
  await frame.locator('input').press('Escape')
  await expect(p.locator('.live-reader[popover]')).toHaveCount(0)
  assert.equal(await p.locator('iframe').getAttribute('sandbox'), 'allow-scripts')
  const box = await p.locator('[data-id="direction"]').boundingBox()
  await p.mouse.move(box.x + 70, box.y + 40)
  await p.mouse.down()
  await p.mouse.move(box.x + 125, box.y + 57, { steps: 8 })
  await p.mouse.up()
  await expect.poll(() => store.branch('direction').nodes[0].x).toBeGreaterThan(0)
  await p.waitForTimeout(1450)
  await expect(frame.locator('output')).toHaveText('0.73')
  await p.getByTitle('查找', { exact: true }).click()
  await p.locator('.find input').fill('第二轮讨论')
  await p.locator('.results button').first().click()
  await expect(p.locator('[data-id="round"]')).toHaveClass(/chosen/)
  await p.getByTitle('添加文件', { exact: true }).click()
  await p.getByLabel('搜索文件').fill('agent-canvas')
  await p.locator('.files button').first().click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await expect
    .poll(
      () =>
        store.context({ page: 'plan' }).items.filter((n) => n.path === 'docs/agent-canvas.md')
          .length,
    )
    .toBe(1)
})

test('limit HTML mounts, switch active embed, missing and restored sources', async (t) => {
  const opts = options('embeds'),
    dir = path.dirname(opts.file)
  const doc = blank('实验项目')
  for (let i = 0; i < 20; i++) {
    doc.nodes.push({
      kind: 'file',
      title: '示例 ' + i,
      id: 'ex' + i,
      parent: 'root',
      body: '',
      path: 'sample.html',
      x: 310 + 420 * (i % 4),
      y: -480 + 260 * Math.floor(i / 4),
    })
  }
  fs.writeFileSync(opts.file, JSON.stringify(validate(doc)))
  const p = await page(1600, 1100)
  const { url } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await p.goto(url)
  await expect(p.locator('.resource .fault').first()).toBeVisible()
  fs.copyFileSync('examples/curve.html', path.join(dir, 'sample.html'))
  await expect(p.locator('iframe')).toHaveCount(2)
  const first = await p
    .locator('.activate')
    .first()
    .evaluate((el) => el.closest('section').dataset.id)
  await p.locator('.activate').first().click()
  await expect(p.locator('[data-id="' + first + '"] iframe')).toHaveCount(1)
  await expect(p.locator('iframe')).toHaveCount(2)
})

test('free cards, explicit links, right click, persistent stacking and areas', async (t) => {
  const opts = options('free')
  const p = await page(1240, 840)
  const { url, etag } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  const store = project(opts.file, opts.session)
  const at = (id) => store.read().index.get(id)
  await patch(
    opts,
    etag,
    add({ id: 'a', title: '甲', x: 0, y: 0 }),
    add({ id: 'b', title: '乙', x: 450, y: 0 }),
  )
  await p.goto(url)
  const a = p.locator('[data-id="a"]'),
    b = p.locator('[data-id="b"]')
  await expect(a).toBeVisible()
  await expect(p.locator('.wires path')).toHaveCount(0)
  await expect(p.locator('[data-id="root"]')).toHaveCount(0)
  await a.click()
  await p.getByTitle('文字', { exact: true }).click()
  await inlineText(p, '独立卡片')
  await expect(p.locator('.paper')).toHaveCount(3)
  assert.equal(store.read().doc.nodes.at(-1).from, undefined)
  await expect(p.locator('.wires path')).toHaveCount(0)
  await p.mouse.click(40, 112, { button: 'right' })
  const action = (label) => p.getByRole('menuitem', { name: label, exact: true }).click()
  await action('文字')
  await inlineText(p, '指针位置')
  await expect(p.locator('.paper')).toHaveCount(4)
  const placed = store.read().doc.nodes.at(-1)
  assert(Number.isFinite(placed.x) && !placed.from)
  await a.click({ button: 'right' })
  await action('连接到另一张卡片')
  await b.click()
  await expect(p.locator('.wires path')).toHaveCount(1)
  assert.equal(at('b').from, 'a')
  await b.click({ button: 'right' })
  await action('断开来线')
  await expect(p.locator('.wires path')).toHaveCount(0)
  await a.click({ button: 'right' })
  await action('图层')
  await action('置于顶层')
  await expect.poll(() => at('a').z).toBeGreaterThan(2)
  await expect.poll(() => a.evaluate((el) => el.style.zIndex)).toBe('4')
  await p.getByTitle('撤销', { exact: true }).click()
  await expect.poll(() => at('a').z).toBe(undefined)
  const r1 = await a.boundingBox(),
    r2 = await b.boundingBox()
  await p.mouse.move(r1.x - 12, r1.y - 10)
  await p.mouse.down()
  await p.mouse.move(r2.x + r2.width + 10, r2.y + r2.height + 10, { steps: 8 })
  await p.mouse.up()
  await expect(p.locator('.paper.chosen')).toHaveCount(2)
  await a.click({ button: 'right' })
  await action('放入区域')
  await inlineText(p, '一期材料', '区域名称')
  const g = p.locator('.area-label')
  await expect(g).toHaveText('一期材料')
  const r = await g.boundingBox()
  await p.mouse.move(r.x + 40, r.y + 10)
  await p.mouse.down()
  await p.mouse.move(r.x + 80, r.y + 40, { steps: 6 })
  await p.mouse.up()
  await expect.poll(() => at('a').x).toBeGreaterThan(0)
  assert.equal(at('b').x - at('a').x, 450)
  await g.click({ button: 'right' })
  await action('解散区域')
  await expect(g).toHaveCount(0)
  assert.equal(store.read().doc.nodes.length, 5)
})

test('continuous diagonal pan from the bottom of an HTML preview crosses its edge', async (t) => {
  const opts = options('edge')
  copyDemo(opts.file)
  const p = await page(752, 739)
  const { url, etag } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await p.goto(url)
  const embed = p.locator('[data-id=experiment] iframe')
  await expect(p.frameLocator('iframe').locator('output')).toHaveText('0.72')
  await waitForCamera(p)
  const box = await embed.boundingBox()
  // One continuous scroll sequence is latched to the original hit target.
  // Separate mouse.wheel calls can retarget and miss this regression.
  const x = Math.round(box.x + box.width * 0.62),
    y = Math.round(box.y + box.height * 0.89)
  await p.mouse.move(x, y)
  await p.mouse.click(x, y, { button: 'right' })
  await expect(p.locator('.context-menu')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(p.locator('.context-menu')).toHaveCount(0)
  const start = await cameraState(p)
  const cdp = await p.context().newCDPSession(p)
  for (const sign of [1, -1]) {
    await cdp.send('Input.synthesizeScrollGesture', {
      x,
      y,
      xDistance: sign * 180,
      yDistance: -sign * 180,
      speed: 640,
      gestureSourceType: 'mouse',
      preventFling: true,
    })
    const expected = sign === 1 ? 180 : 0
    await expect
      .poll(async () => Math.abs((await cameraState(p)).x - start.x - expected))
      .toBeLessThan(1)
    await expect
      .poll(async () => Math.abs((await cameraState(p)).y - start.y + expected))
      .toBeLessThan(1)
    assert.equal((await cameraState(p)).z, start.z)
  }
  assert.equal(project(opts.file).read().etag, etag)
})

test('wheel over an HTML preview pans and zooms, controls work in the browser', async (t) => {
  const opts = options('trackpad')
  copyDemo(opts.file)
  const p = await page(1260, 815)
  const { url, etag } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await p.goto(url)
  const embed = p.locator('[data-id="experiment"] iframe')
  const frame = p.frameLocator('[data-id="experiment"] iframe')
  await expect(frame.locator('output')).toHaveText('0.72')
  await waitForCamera(p)
  const box = await embed.boundingBox()
  const transform = () =>
    p.locator('.world').evaluate((el) => {
      const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform)
      return { x: matrix.e, y: matrix.f, z: matrix.a }
    })
  const start = await transform()
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await p.mouse.wheel(32, 44)
  await expect.poll(async () => (await transform()).x).toBeCloseTo(start.x - 32, 0)
  await expect.poll(async () => (await transform()).y).toBeCloseTo(start.y - 44, 0)
  const afterPan = await embed.boundingBox()
  const x = afterPan.x + afterPan.width * 0.6,
    y = afterPan.y + afterPan.height * 0.25
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x,
    y,
    deltaX: 0,
    deltaY: -20,
    modifiers: 2,
  })
  await expect.poll(async () => (await transform()).z).toBeGreaterThan(start.z)
  const afterPinch = await embed.boundingBox()
  assert(Math.abs(afterPinch.x + afterPinch.width * 0.6 - x) < 3)
  assert(Math.abs(afterPinch.y + afterPinch.height * 0.25 - y) < 3)
  const beforeDrag = await transform()
  await expect(frame.locator('input')).toBeHidden()
  await p.mouse.dblclick(
    afterPinch.x + afterPinch.width * 0.5,
    afterPinch.y + afterPinch.height * 0.5,
  )
  await p.waitForSelector('.live-reader[data-phase=open]')
  await expect(frame.locator('input')).toBeVisible()
  const opened = await embed.boundingBox()
  // Use the geometry of the open page, now in the top layer.
  const local = await frame.locator('input').evaluate((el) => {
    const b = el.getBoundingClientRect()
    return {
      x: b.x / innerWidth,
      y: b.y / innerHeight,
      w: b.width / innerWidth,
      h: b.height / innerHeight,
    }
  })
  const slider = {
    x: opened.x + local.x * opened.width,
    y: opened.y + local.y * opened.height,
    width: local.w * opened.width,
    height: local.h * opened.height,
  }
  await p.mouse.move(slider.x + slider.width * 0.72, slider.y + slider.height / 2)
  await p.mouse.down()
  await p.mouse.move(slider.x + slider.width * 0.24, slider.y + slider.height / 2, { steps: 8 })
  await p.mouse.up()
  await expect
    .poll(async () => Number(await frame.locator('output').textContent()))
    .toBeLessThan(0.4)
  await frame.locator('input').press('Escape')
  await expect(p.locator('.live-reader[popover]')).toHaveCount(0)
  assert.deepEqual(await transform(), beforeDrag)
  assert.equal(project(opts.file).read().etag, etag)
  await p.setViewportSize({ width: 582, height: 765 })
  await expect(p.locator('.spatial')).toBeVisible()
  await expect(p.locator('header .modes')).toHaveCount(0)
  await p.getByTitle('适应画布').click()
  await expect.poll(async () => (await transform()).z).toBeLessThan(1)
  await waitForCamera(p)
  const small = await embed.boundingBox()
  assert(Math.abs(small.width / small.height - box.width / box.height) < 0.01)
  await expect
    .poll(async () => Number(await frame.locator('output').textContent()))
    .toBeLessThan(0.4)
  const before = await transform()
  await p.mouse.move(small.x + small.width * 0.5, small.y + small.height * 0.5)
  await p.mouse.wheel(0, -42)
  await expect.poll(async () => (await transform()).y).toBeCloseTo(before.y + 42, 0)
  await expect(p.locator('.wires path').first()).toBeVisible()
  await p.locator('[data-id=experiment] .resource').evaluate((el) => {
    for (const [type, scale] of [
      ['gesturestart', 1],
      ['gesturechange', 1.1],
      ['gestureend', 1.1],
    ]) {
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        clientX: innerWidth / 2,
        clientY: innerHeight / 2,
        scale,
      })
      el.dispatchEvent(event)
    }
  })
  await expect.poll(async () => (await transform()).z).toBeCloseTo(before.z * 1.1, 3)
  assert.equal(project(opts.file).read().etag, etag)
})

test('ordinary HTML preview owns no canvas input and the opened page keeps form state', async (t) => {
  const opts = options('plain-web'),
    p = await page(752, 739)
  const { url, etag } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  fs.writeFileSync(
    path.join(path.dirname(opts.file), 'test.htm'),
    `<!doctype html>
 <style>body{height:2500px;margin:0}input{width:90%;height:80px}</style>
 <input aria-label="example"><output>0</output>
 <script>let sum=0,prev=0,browsing=false
 document.addEventListener('click',()=>{document.querySelector('output').textContent=++sum})</script>`,
  )
  const saved = await patch(
    opts,
    etag,
    add({ id: 'web', title: 'A web page', kind: 'file', path: 'test.htm' }),
  )
  await p.goto(url)
  const iframe = p.locator('iframe')
  const web = p.frameLocator('iframe')
  await expect(web.locator('output')).toHaveText('0')
  await waitForCamera(p)
  const b = await iframe.boundingBox()
  const x = b.x + 50,
    y = b.y + 30
  await p.mouse.click(x, y)
  await expect(p.locator('section.chosen')).toHaveCount(1)
  await expect(web.locator('output')).toHaveText('0')
  await p.mouse.dblclick(x, y)
  await p.waitForSelector('.live-reader[data-phase=open]')
  const field = web.getByRole('textbox')
  await field.click()
  await expect(web.locator('output')).toHaveText('1')
  await field.fill('held')
  const initial = await cameraState(p)
  const big = await iframe.boundingBox()
  await p.mouse.move(big.x + 100, big.y + 125)
  await p.mouse.wheel(0, 100)
  await expect.poll(() => field.evaluate(() => scrollY)).toBeGreaterThan(0)
  assert.deepEqual(await cameraState(p), initial)
  await field.press('Escape')
  await expect(p.locator('.live-reader[popover]')).toHaveCount(0)
  await p.mouse.dblclick(x, y)
  await p.waitForSelector('.live-reader[data-phase=open]')
  await expect(field).toHaveValue('held')
  await expect(web.locator('output')).toHaveText('1')
  assert.equal(project(opts.file).read().etag, saved.etag)
})

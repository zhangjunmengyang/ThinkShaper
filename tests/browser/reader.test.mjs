import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { unzipSync } from 'fflate'
import { project } from '../../src/cli/project.mjs'
import { root, run, options, add, patch, copyDemo } from '../project.mjs'
import { browser, page, waitForCamera, cameraState, expect } from './setup.mjs'

test('inline focus, exact camera return, gesture anchors, editable zoom and animation interruption', async (t) => {
  const opts = options('camera')
  copyDemo(opts.file)
  const p = await page(766, 760)
  const { url, etag } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await p.goto(url)
  const root = p.locator('.central .branch-name'),
    child = p.locator('[data-branch="canvas"] .branch-name')
  const input = p.getByLabel('分支标题')
  await expect(p.frameLocator('iframe').locator('output')).toHaveText('0.72')
  await waitForCamera(p)
  const initial = await cameraState(p)
  await expect(p.locator('.tree-preview')).toBeVisible()
  const base = await p.locator('[data-id=plan]').evaluate((el) => el.style.transform)
  await p.evaluate(() => {
    const world = document.querySelector('.world')
    window.samples = []
    new MutationObserver(() => window.samples.push(world.style.transform)).observe(world, {
      attributes: true,
      attributeFilter: ['style'],
    })
  })
  await root.dblclick()
  await waitForCamera(p)
  const focused = await cameraState(p)
  assert(focused.z > initial.z)
  await expect(p.locator('.tree-preview')).toHaveCount(0)
  await expect(p.locator('.tree-branches .central')).toBeVisible()
  assert.equal(await p.locator('[data-id=plan]').evaluate((el) => el.style.transform), base)
  const selected = await p.locator('.central').boundingBox(),
    fold = await p.locator('.central .fold').boundingBox()
  assert(
    fold.x > selected.x + selected.width + 3 * focused.z,
    'Fold control touches selection ring',
  )
  assert(Math.abs(fold.y + fold.height / 2 - selected.y - selected.height / 2) < 1)
  assert((await p.evaluate(() => new Set(window.samples).size)) > 3)
  await expect(p.locator('dialog')).toHaveCount(0)
  await expect(root).toBeInViewport()
  await expect(child).toBeInViewport()
  await p.keyboard.press('Tab')
  await expect(input).toBeFocused()
  await input.fill('不应该保存')
  await p.keyboard.press('Escape')
  await expect(input).toHaveCount(0)
  await p.keyboard.press('Escape')
  await waitForCamera(p)
  assert.deepEqual(await cameraState(p), initial)
  await expect(p.locator('.tree-preview')).toBeVisible()
  await child.dblclick()
  await waitForCamera(p)
  await expect(child).toHaveAttribute('aria-pressed', 'true')
  const rect = await child.boundingBox()
  assert(Math.abs(rect.x + rect.width / 2 - 383) < 2)
  await p.keyboard.press('Tab')
  await expect(input).toBeFocused()
  await expect(input).toBeInViewport()
  await p.keyboard.press('Escape')
  await p.keyboard.press('Escape')
  await waitForCamera(p)
  assert.deepEqual(await cameraState(p), initial)
  await child.click()
  await child.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect()
    for (const [type, scale] of [
      ['gesturestart', 1],
      ['gesturechange', 1.5],
      ['gestureend', 1.5],
    ]) {
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        clientX: x + width / 2,
        clientY: y + height / 2,
        scale,
      })
      el.dispatchEvent(event)
      if (!event.defaultPrevented) throw Error('Unconsumed pinch')
    }
  })
  await waitForCamera(p)
  const pinch = await cameraState(p)
  await expect(child).toHaveAttribute('aria-pressed', 'true')
  await expect(p.locator('.tree-branches .central')).toBeVisible()
  await child.evaluate(async (el) => {
    await Promise.all(el.parentElement.getAnimations().map((a) => a.finished))
  })
  assert(Math.abs(pinch.z - initial.z * 1.5) < 0.001)
  const before = await child.boundingBox()
  await child.evaluate((el) => {
    const b = el.getBoundingClientRect()
    el.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        clientX: b.x + b.width / 2,
        clientY: b.y + b.height / 2,
        deltaY: -17,
      }),
    )
  })
  await waitForCamera(p)
  const after = await child.boundingBox()
  assert(after.width > before.width)
  assert(Math.abs(after.x + after.width / 2 - before.x - before.width / 2) < 1)
  assert(Math.abs(after.y + after.height / 2 - before.y - before.height / 2) < 1)
  await child.click()
  await p.keyboard.press('Shift+2')
  await p
    .locator('.spatial')
    .evaluate((el) => el.dispatchEvent(new WheelEvent('wheel', { deltaX: 58, cancelable: true })))
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const interrupted = await cameraState(p)
  await waitForCamera(p)
  assert.deepEqual(await cameraState(p), interrupted)
  await p.keyboard.press('Control+0')
  await waitForCamera(p)
  assert.equal((await cameraState(p)).z, 1)
  await p.keyboard.press('Shift+1')
  await waitForCamera(p)
  assert.deepEqual(await cameraState(p), initial)
  assert.equal(project(opts.file).read().etag, etag)
})

test('live web zoom session', async (t) => {
  const opts = options('live')
  copyDemo(opts.file)
  const p = await page(752, 739)
  const { url } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await p.goto(url)
  const slider = p.frameLocator('iframe').locator('input')
  await expect(slider).toHaveValue('0.72')
  await expect(slider).toBeHidden()
  await waitForCamera(p)
  const world = () => p.locator('.world').evaluate((el) => el.style.transform)
  const initial = await world()
  await p.getByTitle('浏览网页').click()
  await p.waitForSelector('.live-reader[data-phase=open]')
  await slider.press('Home')
  await expect(slider).toHaveValue('0')
  await slider.press('End')
  await slider.press('Escape')
  await expect(p.locator('.live-reader[popover]')).toHaveCount(0)
  await expect(slider).toBeHidden()
  await expect(slider).toHaveValue('1')
  const preview = await p.locator('iframe').boundingBox()
  await p.mouse.dblclick(preview.x + preview.width * 0.62, preview.y + preview.height * 0.89)
  await p.waitForSelector('.live-reader[data-phase=open]')
  await expect(slider).toBeVisible()
  await expect(slider).toHaveValue('1')
  await p.getByTitle('返回画布').click()
  await expect(p.locator('.live-reader[popover]')).toHaveCount(0)
  assert.equal(await world(), initial)
  await p.locator('.filename').filter({ hasText: 'agent-canvas' }).click()
  await p.waitForSelector('.reader[data-phase=open][open]')
  await p.keyboard.press('Escape')
  await expect(p.locator('.reader[open]')).toHaveCount(0)
  await p.getByTitle('进入子画布').click()
  await expect(p.getByTitle('上一级')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(p.getByTitle('进入子画布')).toBeVisible()
  await expect.poll(world).toBe(initial)
})

test('PDF opens lazily, renders selectable text and remembers the page', async (t) => {
  const opts = options('pdf'),
    p = await page(700, 690)
  await p.setContent('<p style="break-after:page">First document</p><p>Second document</p>')
  await p.pdf({ path: path.join(path.dirname(opts.file), 'two.pdf') })
  const { url, etag } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await patch(opts, etag, add({ id: 'pdf', kind: 'file', title: 'Book', path: 'two.pdf' }))
  const modules = []
  p.on('request', (r) => {
    if (r.url().endsWith('.mjs')) modules.push(r.url())
  })
  await p.goto(url)
  await expect(p.locator('.pdf-cover')).toBeVisible()
  assert.equal(modules.length, 0)
  await p.locator('.pdf-cover').click()
  await expect(p.locator('.pdf-text')).toContainText('First document')
  await p.getByTitle('下一页').click()
  await expect(p.locator('.pdf-text')).toContainText('Second document')
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog.reader')).toHaveCount(0)
  await p.locator('.pdf-cover').click()
  await expect(p.locator('.pdf-text')).toContainText('Second document')
})

test('pinch through a Markdown card and back, preserve scroll and interrupted flight', async (t) => {
  const opts = options('pinchthrough')
  const { url, etag } = await run('open', opts)
  const p = await page(650, 720)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await patch(
    opts,
    etag,
    add({ id: 'text', title: 'Long document', body: '## Heading\n\n' + 'Read me.\n\n'.repeat(80) }),
  )
  await p.goto(url)
  const card = p.locator('[data-id=text]')
  await expect(card).toBeVisible()
  await p.waitForTimeout(210)
  const world = () => p.locator('.world').evaluate((el) => el.style.transform)
  const origin = await world()
  const pinch = (el, dy) =>
    el.evaluate((a, deltaY) => {
      const b = a.getBoundingClientRect()
      a.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY,
          ctrlKey: true,
          clientX: b.x + b.width / 2,
          clientY: b.y + b.height / 2,
          bubbles: true,
          cancelable: true,
        }),
      )
    }, dy)
  await pinch(card, -52)
  const body = p.locator('dialog.reader[data-phase=open] .reader-body')
  await expect(body).toBeVisible()
  await body.evaluate((el) => (el.scrollTop = 830))
  await p.waitForTimeout(130)
  await pinch(body, 45)
  await expect(p.locator('dialog.reader')).toHaveCount(0)
  await expect.poll(world).toBe(origin)
  await card.click()
  await p.keyboard.press('Shift+2')
  await expect(body).toBeVisible()
  assert.equal(await body.evaluate((el) => el.scrollTop), 830)
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog.reader')).toHaveCount(0)
  await card.dblclick()
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog.reader')).toHaveCount(0)
  assert.equal(await world(), origin)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await card.dblclick()
  await expect(body).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog.reader')).toHaveCount(0)
})

test('browser transfer preview, multiple references, portable ZIP excludes unrelated data', async (t) => {
  const opts = options('transfer'),
    p = await page(690, 712)
  const { url } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  const base = path.dirname(opts.file),
    store = project(opts.file, opts.session)
  fs.mkdirSync(path.join(base, 'archive'))
  for (const file of ['hello.md', 'other.md', 'private.md', 'archive/hello.md'])
    fs.writeFileSync(path.join(base, file), '# ' + file)
  await p.goto(url)
  await p.getByTitle('更多', { exact: true }).click()
  const data = {
    nodes: [{ id: 'demo', type: 'text', x: 0, y: 0, width: 310, height: 180, text: 'Hello' }],
  }
  await p.getByLabel('选择 JSON Canvas 文件').setInputFiles({
    name: 'demo.canvas',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await p.getByText('加入当前画布').waitFor()
  assert.equal(store.context().total, 0)
  await p.getByText('加入当前画布').click()
  // The board updates behind the import dialog. Drops are intentionally
  // ignored until that dialog has closed and returned control to the board.
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await expect(p.locator('.paper')).toHaveCount(1)
  await expect.poll(() => store.context().editing).toBe(false)
  await waitForCamera(p)
  await p.evaluate(() => {
    const dataTransfer = new DataTransfer()
    for (const f of ['hello.md', 'other.md']) dataTransfer.items.add(new File(['sample'], f))
    window.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
  })
  const chooser = p.getByRole('dialog', { name: '添加文件' })
  const confirm = chooser.getByRole('button', { name: '添加到画布' })
  await expect(confirm).toBeDisabled()
  await chooser.getByLabel('hello.md', { exact: true }).check()
  await chooser.getByLabel('other.md', { exact: true }).check()
  await expect(chooser.getByLabel('archive/hello.md')).not.toBeChecked()
  await confirm.click()
  await expect(p.locator('section.file')).toHaveCount(2)
  await p.getByTitle('更多', { exact: true }).click()
  await p.getByText('下载便携包').click()
  const event = p.waitForEvent('download')
  await p.getByText('下载 ZIP').click()
  const bytes = fs.readFileSync(await (await event).path())
  const entries = unzipSync(bytes)
  assert.deepEqual(Object.keys(entries).sort(), [
    'ThinkShaper/hello.md',
    'ThinkShaper/other.md',
    'ThinkShaper/project.thinkshaper',
  ])
  const copy = options('roundtrip')
  for (const name in entries)
    fs.writeFileSync(path.join(path.dirname(copy.file), path.basename(name)), entries[name])
  const moved = project(copy.file)
  assert.equal(moved.context().total, 3)
  assert.equal(
    moved.source(moved.context().items.find((n) => n.path === 'hello.md').id).text,
    '# hello.md',
  )
})

test('media playback position, file zoom and image enlargement', async (t) => {
  const opts = options('media'),
    p = await page(825, 780)
  const { url, etag } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  const audio = Buffer.alloc(44 + 8000 * 6)
  audio.write('RIFF')
  audio.writeUInt32LE(audio.length - 8, 4)
  audio.write('WAVEfmt ', 8)
  audio.writeUInt32LE(16, 16)
  audio.writeUInt16LE(1, 20)
  audio.writeUInt16LE(1, 22)
  audio.writeUInt32LE(8000, 24)
  audio.writeUInt32LE(16000, 28)
  audio.writeUInt16LE(2, 32)
  audio.writeUInt16LE(16, 34)
  audio.write('data', 36)
  audio.writeUInt32LE(audio.length - 44, 40)
  fs.writeFileSync(path.join(path.dirname(opts.file), 'tone.wav'), audio)
  fs.copyFileSync('public/icon.svg', path.join(path.dirname(opts.file), 'picture.svg'))
  await patch(
    opts,
    etag,
    add({ id: 'tone', title: 'Audio', kind: 'file', path: 'tone.wav' }),
    add({ id: 'pic', title: 'Image', kind: 'file', path: 'picture.svg' }),
  )
  await p.goto(url)
  const sound = p.locator('audio')
  await expect.poll(() => sound.evaluate((el) => el.duration)).toBe(3)
  await sound.evaluate((el) => {
    el.currentTime = 1.25
  })
  await p.getByTitle('放大查看', { exact: true }).click()
  await p.waitForSelector('.live-reader[data-phase=open]')
  await expect.poll(() => sound.evaluate((el) => el.currentTime)).toBeCloseTo(1.25, 1)
  await sound.evaluate((el) => {
    el.currentTime = 2
  })
  await p.keyboard.press('Escape')
  await expect(p.locator('.live-reader[popover]')).toHaveCount(0)
  await expect.poll(() => sound.evaluate((el) => el.currentTime)).toBeCloseTo(2, 1)
  await p.locator('[data-id=pic] img').dblclick()
  await p.locator('.picture img').click()
  await expect(p.locator('.picture.original')).toBeVisible()
})

test('10k-line Markdown opens a continuous document, jumps to exact source line and resumes', async (t) => {
  const opts = options('long'),
    p = await page(766, 760)
  const { url, etag } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  fs.writeFileSync(
    path.join(path.dirname(opts.file), 'big.md'),
    Array.from({ length: 10000 }, (_, i) => '## Title ' + (i + 1)).join('\n'),
  )
  await patch(opts, etag, add({ id: 'book', kind: 'file', title: 'Book', path: 'big.md' }))
  await p.goto(url)
  await p.getByTitle('查找', { exact: true }).click()
  await p.locator('.find input').fill('Title 9876')
  await p.locator('.results button').filter({ hasText: '第 9876 行' }).click()
  await p.waitForSelector('dialog.reader[data-phase=open]')
  await expect(p.locator('.located')).toHaveText('Title 9876')
  await expect(p.locator('.located')).toBeInViewport()
  const input = p.getByRole('textbox', { name: '正文', exact: true })
  await expect(input).toHaveCount(1)
  await expect(p.getByRole('button', { name: '下一段' })).toHaveCount(0)
  await expect(input.locator('h2')).toHaveCount(10000)
  const file = path.join(path.dirname(opts.file), 'big.md')
  const original = fs.readFileSync(file, 'utf8')
  const before = await p.locator('.reader-body').evaluate((el) => el.scrollTop)
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog.reader')).toHaveCount(0)
  await p.locator('.filename').click()
  await p.waitForSelector('dialog.reader[data-phase=open]')
  await expect.poll(() => p.locator('.reader-body').evaluate((el) => el.scrollTop)).toBe(before)
  const row = input.getByText('Title 9856', { exact: true })
  await row.click()
  await input.press('End')
  await input.press('Shift+ArrowDown')
  await expect
    .poll(() => p.evaluate(() => getSelection().toString().trim()))
    .toContain('Title 9857')
  await input.press('Backspace')
  await expect(input.locator('h2')).toHaveCount(9999)
  await input.press('ControlOrMeta+z')
  await expect(input.locator('h2')).toHaveCount(10000)
  await row.click()
  await input.press('End')
  await p.keyboard.insertText('已编辑')
  await input.press('Escape')
  await expect(p.locator('dialog.reader')).toHaveCount(0)
  assert.equal(
    fs.readFileSync(file, 'utf8'),
    original.replace('Title 9856\n', 'Title 9856已编辑\n'),
  )
})

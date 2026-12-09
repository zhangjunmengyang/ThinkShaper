import { test, expect, type Page } from '@playwright/test'

// Read the browser's composite screenshot, including paper, native ink and DOM cards.
async function pixels(page: Page) {
  const png = (await page.screenshot({ scale: 'css' })).toString('base64')
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const rgba = ctx.getImageData(0, 0, image.width, image.height).data
    const find = (color: string) => {
      // Exclude the navigation, inspector and toolbar.
      const rgb = Number.parseInt(
        getComputedStyle(document.querySelector('.canvas-engine')!)
          .getPropertyValue('--canvas-paper-' + color + '-light')
          .trim()
          .slice(1),
        16,
      )
      let left = image.width,
        top = image.height,
        right = 0,
        bottom = 0
      for (let y = 130; y < image.height - 80; y++) {
        for (let x = 369; x < image.width - 80; x++) {
          const i = 4 * (y * image.width + x)
          if (((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]) !== rgb)
            continue
          left = Math.min(left, x)
          top = Math.min(top, y)
          right = Math.max(right, x)
          bottom = Math.max(bottom, y)
        }
      }
      return { left, top, right, bottom, rgb }
    }
    return { yellow: find('yellow'), green: find('green') }
  }, png)
}

async function pixel(page: Page, x: number, y: number) {
  const data = await page.screenshot({
    clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 },
    scale: 'css',
  })
  return page.evaluate(async (base64) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + base64
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return (r << 16) | (g << 8) | b
  }, data.toString('base64'))
}

test('示例画布上拖起黄便签、单击绿便签，交叠处立即显示所拿的纸面', async ({
  page,
}) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const { yellow, green } = await pixels(page)
  expect(yellow.right - yellow.left).toBeGreaterThan(90)
  expect(green.right - green.left).toBeGreaterThan(90)
  const x = Math.max(yellow.left, green.left) + 22
  const y = green.top + 15
  await page.mouse.move(yellow.left + 24, yellow.top + 24)
  await page.mouse.down()
  await page.mouse.move(
    yellow.left + 24,
    yellow.top + 24 + y - yellow.bottom + 24,
    { steps: 10 },
  )
  await expect
    .poll(() => pixel(page, x, y), { message: '拖动中黄纸面应盖住绿纸面' })
    .toBe(yellow.rgb)
  await page.mouse.up()
  await expect
    .poll(() => pixel(page, x, y), { message: '松手后黄纸面应保持在前' })
    .toBe(yellow.rgb)
  await page.mouse.click(x, green.bottom - 17)
  await expect
    .poll(() => pixel(page, x, y), { message: '单击下层绿便签后立即置顶' })
    .toBe(green.rgb)
  await page.mouse.click(x, green.top - 20)
  await expect
    .poll(() => pixel(page, x, y), {
      message: '从露出的边缘单击黄便签后立即置顶',
    })
    .toBe(yellow.rgb)
  await page.mouse.dblclick(x, y)
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText(
    '拖动时，手感来自哪里？',
  )
  await page.reload()
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await expect.poll(() => pixel(page, x, y)).toBe(yellow.rgb)
})

test('区域内的便签也能盖住跨边界的便签，松手后仍属于原区域', async ({
  page,
}) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await page.getByRole('button', {name:'画布页菜单'}).click()
  await page.getByRole('button', { name: '新建画布页' }).click()
  await page.getByLabel('画布页名称').fill('重叠区域')
  await page.getByRole('button', { name: '创建画布页', exact: true }).click()
  await expect(page.locator('.board-title')).toContainText('重叠区域')
  const rail = page.getByRole('navigation', { name: '画布工具' })
  const note = rail.getByRole('button', { name: '便签', exact: true })
  async function drop(x: number, y: number, title: string) {
    const box = (await note.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 10 })
    await page.mouse.up()
    await page.locator('textarea.excalidraw-wysiwyg').fill(title)
    await page.keyboard.press('Escape')
  }
  await drop(690, 420, '内')
  await rail.getByRole('button', { name: '区域', exact: true }).click()
  await page.mouse.move(540, 310)
  await page.mouse.down()
  await page.mouse.move(803, 550, { steps: 10 })
  await page.mouse.up()
  await expect(page.locator('[data-region-title]')).toHaveCount(1)
  await drop(836, 433, '外')
  await page.mouse.click(877, 460)
  const bar = page.getByRole('group', {name:'选中对象'})
  await expect(bar.getByRole('button')).toHaveCount(2)
  const bounds = (await bar.boundingBox())!
  expect(Math.abs(bounds.x + bounds.width / 2 - 836)).toBeLessThan(10)
  expect(bounds.y + bounds.height).toBeLessThan(433)
  await bar.getByTitle('便签颜色', {exact:true}).click()
  await bar.getByTitle('便签颜色 · 草绿').click()
  const { yellow, green } = await pixels(page)
  await expect.poll(() => pixel(page, 757, 403)).toBe(green.rgb)
  await page.mouse.click(656, 430)
  await expect.poll(() => pixel(page, 757, 403)).toBe(yellow.rgb)
  await page.mouse.click(877, 460)
  await expect.poll(() => pixel(page, 757, 403)).toBe(green.rgb)
  await page.mouse.move(650, 418)
  await page.mouse.down()
  await page.mouse.move(660, 427, { steps: 6 })
  await expect.poll(() => pixel(page, 757, 403)).toBe(yellow.rgb)
  await page.mouse.up()
  await expect.poll(() => pixel(page, 757, 403)).toBe(yellow.rgb)
  await page.reload()
  await expect(page.locator('[data-region-title]')).toHaveCount(1)
  await expect.poll(() => pixel(page, 757, 403)).toBe(yellow.rgb)
  const membership = await page.evaluate(async () => {
    const id = localStorage.getItem('thinkshaper-active')!
    const db = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open('thinkshaper-boards')
      r.onsuccess = () => ok(r.result)
    })
    try {
      const b = await new Promise<any>((ok) => {
        const r = db.transaction('boards').objectStore('boards').get(id)
        r.onsuccess = () => ok(r.result)
      })
      const scene = b.snapshot.excalidraw
      const els = scene.scenes[scene.pageId].elements.filter(
        (e: any) => !e.isDeleted,
      )
      const frame = els.find((e: any) => e.type === 'frame')
      const inner = els.find(
        (e: any) => e.id === els.find((t: any) => t.text === '内').containerId,
      )
      return inner.frameId === frame.id
    } finally {
      db.close()
    }
  })
  expect(membership).toBe(true)
})

test('便签从原纸面连续放大，过渡中的整张纸同时褪色', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const { yellow } = await pixels(page)
  // Stop the real transition at an exact time to inspect composited pixels.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const dialog = document.querySelector<HTMLDialogElement>('dialog[data-note-zoom]')
      if (!dialog) return
      const motion = [...dialog.getAnimations({ subtree: true }), ...document.querySelector('.canvas-engine')!.getAnimations()]
      if (!motion.length) return
      observer.disconnect()
      for (const a of motion) { a.pause(); a.currentTime = 0 }
    })
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-note-zoom'] })
  })
  await page.mouse.dblclick(yellow.left + 25, yellow.top + 25)
  const dialog = page.getByRole('dialog', {name: '文档视图'})
  await expect(dialog).toHaveAttribute('data-note-zoom','')
  const start = await dialog.evaluate(el => {
    const [x,y] = getComputedStyle(el).clipPath.slice(8).split(',')[0].split(' ').map(parseFloat)
    return {x,y}
  })
  expect(Math.abs(start.x - yellow.left)).toBeLessThan(3)
  expect(Math.abs(start.y - yellow.top)).toBeLessThan(3)
  const colors: number[] = []
  for (const progress of [0.25, 0.50, 0.75]) {
    await dialog.evaluate((el, p) => {
      for (const a of [...el.getAnimations({subtree:true}), ...document.querySelector('.canvas-engine')!.getAnimations()]) a.currentTime = Number(a.effect!.getTiming().duration) * p
    }, progress)
    expect(await page.locator('.canvas-engine').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a)).toBeGreaterThan(1.1)
    const rect = await dialog.evaluate(el => {
      const vertices = getComputedStyle(el).clipPath.slice(8,-1).split(',').map(pair => pair.trim().split(' ').map(parseFloat))
      return {x:vertices[0][0], y:vertices[0][1], width:vertices[1][0]-vertices[0][0], height:vertices[2][1]-vertices[1][1]}
    })
    const x = rect.x + rect.width * .17
    const top = await pixel(page, x, rect.y + rect.height * .25)
    const bottom = await pixel(page, x, rect.y + rect.height * .8)
    expect(bottom).toBe(top)
    colors.push(top & 255)
  }
  expect(colors[0]).toBeLessThan(colors[1])
  expect(colors[1]).toBeLessThan(colors[2])
  await dialog.evaluate(el => [...el.getAnimations({subtree:true}), ...document.querySelector('.canvas-engine')!.getAnimations()].forEach(a => a.play()))
  await expect(dialog).toHaveAttribute('data-spatial-phase', 'open')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(await pixel(page, yellow.left + 25, yellow.top + 25)).toBe(yellow.rgb)
})

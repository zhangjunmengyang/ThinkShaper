import { test, expect } from '@playwright/test'
test('吸附排序、跨导图移动整支、一次撤销', async ({ page }) => {
  await page.goto('/#canvas')
  const face = (name: string) =>
    page.getByRole('treeitem', { name, exact: true }).locator('rect').first()
  await face('体验设计').waitFor()
  async function drag(
    from: string,
    to: string,
    position: 'inside' | 'before' | 'after',
  ) {
    await face(from).hover()
    await face(to).hover()
    const a = (await face(from).boundingBox())!,
      b = (await face(to).boundingBox())!
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
    await page.mouse.down()
    await page.mouse.move(
      b.x + b.width / 2,
      b.y +
        (position === 'before'
          ? -4
          : position === 'after'
            ? b.height + 4
            : b.height / 2),
      { steps: 10 },
    )
    await expect(
      page.locator('[data-drop="' + position + '"]'),
    ).toHaveAttribute('aria-label', to)
    await page.mouse.up()
  }
  const outline = () =>
    page.evaluate(async () => {
      const tools = (window as any).thinkshaper.workspace()
      return (await tools.read({ path: '体验设计.md' })).content as string
    })
  await drag('反馈细节', '交互节奏', 'before')
  await expect.poll(outline).toMatch(/# 体验设计\n- 反馈细节/)
  await page.waitForTimeout(270)
  await drag('创建与展开', '反馈细节', 'inside')
  await expect
    .poll(outline)
    .toMatch(/- 反馈细节[\s\S]*?  - 创建与展开\n- 交互节奏/)
  await page.mouse.click(950, 700, { button: 'right' })
  await page.getByRole('menuitem', { name: '新建思维导图' }).click()
  await page.getByLabel('主题名称').fill('接收导图')
  await page.getByLabel('主题名称').press('Enter')
  await page.keyboard.press('Escape')
  await drag('交互节奏', '接收导图', 'inside')
  await expect(
    page
      .getByRole('tree', { name: '接收导图' })
      .getByRole('treeitem', { name: '拖动与吸附' }),
  ).toBeVisible()
  await expect(
    page
      .getByRole('tree', { name: '体验设计' })
      .getByRole('treeitem', { name: '交互节奏' }),
  ).toHaveCount(0)
  await page.locator('.excalidraw').focus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(
    page
      .getByRole('tree', { name: '体验设计' })
      .getByRole('treeitem', { name: '拖动与吸附' }),
  ).toBeVisible()
  await expect(
    page
      .getByRole('tree', { name: '接收导图' })
      .getByRole('treeitem', { name: '交互节奏' }),
  ).toHaveCount(0)
})
test('只看画布不触发保存，正在编辑的主题刷新后可恢复', async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    ;(window as any).boardWrites = 0
    IDBObjectStore.prototype.put = function (value, ...options) {
      if (this.name === 'boards') (window as any).boardWrites++
      return put.call(this, value, ...options)
    }
  })
  await page.goto('/#canvas')
  const root = page
    .getByRole('treeitem', { name: '体验设计', exact: true })
    .locator('rect')
  await root.waitFor()
  await expect
    .poll(() => page.evaluate(() => (window as any).boardWrites))
    .toBe(1)
  // The first press lifts this map above the two sample notes.
  await root.click()
  await expect.poll(() => page.evaluate(() => (window as any).boardWrites)).toBe(2)
  await root.click()
  await page.mouse.wheel(0, 50)
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => (window as any).boardWrites)).toBe(2)
  await page.reload()
  await root.waitFor()
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => (window as any).boardWrites)).toBe(0)
  await root.click()
  await page.keyboard.press('Space')
  await page.getByLabel('主题名称').fill('刷新前的最后一笔')
  await page.reload()
  await expect(
    page.getByRole('tree', { name: '刷新前的最后一笔' }),
  ).toBeVisible()
})

test('从导图内部留白框选多个子节点，批量删除后一次撤销', async ({ page }) => {
  await page.goto('/#canvas')
  const node = (name: string) =>
    page.getByRole('treeitem', { name, exact: true })
  const drag = async () => {
    await node('反馈细节').locator('rect').first().hover()
    const a = (await node('空间布局').locator('rect').first().boundingBox())!
    const b = (await node('反馈细节').locator('rect').first().boundingBox())!
    const start = {
        x: Math.max(a.x + a.width, b.x + b.width) + 12,
        y: a.y - 6,
      },
      end = {
        x: Math.min(a.x + a.width, b.x + b.width) - 3,
        y: b.y + b.height - 4,
      }
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 14 })
    await page.mouse.up()
    await expect(node('空间布局')).toHaveAttribute('aria-selected', 'true')
    await expect(node('反馈细节')).toHaveAttribute('aria-selected', 'true')
    await expect(node('交互节奏')).toHaveAttribute('aria-selected', 'false')
  }
  await drag()
  await page.keyboard.press('Backspace')
  await expect(node('空间布局')).toHaveCount(0)
  await expect(node('反馈细节')).toHaveCount(0)
  await expect(node('交互节奏')).toBeVisible()
  await page.locator('.excalidraw').focus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(node('空间布局')).toBeVisible()
  await expect(node('反馈细节')).toBeVisible()
  // Undo animates the restored topics out from their parent. Measure their
  // final positions before aiming the second marquee at their right edges.
  await page.getByRole('tree', { name: '体验设计' }).evaluate(async (tree) => {
    await new Promise(requestAnimationFrame)
    await Promise.allSettled(tree.getAnimations({ subtree: true }).map(a => a.finished))
  })
  await drag()
  await node('空间布局').locator('rect').first().click({ button: 'right' })
  await page.getByRole('menuitem', { name: '删除选中分支' }).click()
  await expect(node('反馈细节')).toHaveCount(0)
})

test('框选擦到根节点即选中，混选子节点后删除整张导图可一次撤销', async ({ page }) => {
  await page.goto('/#canvas')
  const tree = page.getByRole('tree', { name: '体验设计', exact: true })
  const root = tree.getByRole('treeitem', { name: '体验设计', exact: true })
  const child = tree.getByRole('treeitem', { name: '空间布局', exact: true })
  const selected = tree.locator('[aria-selected=true]')
  const face = root.locator('.mind-map-face')
  await face.hover()
  const r = (await face.boundingBox())!
  const c = (await child.locator('.mind-map-face').boundingBox())!
  await page.mouse.move(r.x - 15, r.y + r.height / 2)
  await page.mouse.down()
  await page.mouse.move(r.x + 3, r.y + r.height / 2 + 8, { steps: 8 })
  await expect(root).toHaveAttribute('aria-selected', 'true')
  await page.mouse.up()
  await expect(selected).toHaveCount(1)

  // Start in the space beside the middle branch and cross the right edge of the root.
  await page.mouse.move(c.x + c.width + 10, c.y + c.height + 3)
  await page.mouse.down()
  await page.mouse.move(r.x + r.width - 3, r.y + r.height / 2, { steps: 14 })
  await page.mouse.up()
  await expect(root).toHaveAttribute('aria-selected', 'true')
  await expect(child).toHaveAttribute('aria-selected', 'true')
  await expect(selected).toHaveCount(2)
  await page.keyboard.press('Backspace')
  await expect(tree).toHaveCount(0)
  await page.locator('.excalidraw').focus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(root).toBeVisible()
  await expect(child).toBeVisible()
})

test('仅有根节点的导图也显示框选反馈', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await page.mouse.click(950, 700, { button: 'right' })
  await page.getByRole('menuitem', { name: '新建思维导图' }).click()
  const input = page.getByLabel('主题名称')
  await input.fill('独立根节点')
  await page.mouse.click(990, 790)
  const root = page.getByRole('treeitem', { name: '独立根节点', exact: true })
  const r = (await root.locator('.mind-map-face').boundingBox())!
  await expect(root).toHaveAttribute('aria-selected', 'false')
  await page.mouse.move(r.x - 15, r.y + r.height / 2)
  await page.mouse.down()
  await page.mouse.move(r.x + 3, r.y + r.height / 2 + 8, { steps: 8 })
  await page.mouse.up()
  await expect(root).toHaveAttribute('aria-selected', 'true')
  await root.locator('.mind-map-face').click({ button: 'right' })
  await page.getByRole('menuitem', { name: '删除选中内容' }).click()
  await expect(root).toHaveCount(0)
  await expect(page.getByRole('tree', { name: '体验设计' })).toBeVisible()
})

test('拖出组件在落点创建，重叠的导图上仍可拖动缩放手柄', async ({ page }) => {
  await page.goto('/#canvas')
  const rail = page.getByRole('navigation', { name: '画布工具' })
  const face = page
    .getByRole('treeitem', { name: '体验设计', exact: true })
    .locator('.mind-map-face')
  await face.click({ trial: true })
  const box = (await face.boundingBox())!
  const zoom = parseInt(await page.getByTitle('恢复 100%').innerText()) / 100
  const corner = { x: box.x + box.width * 0.25, y: box.y + box.height * 0.5 }
  const center = { x: corner.x - 80 * zoom - 4, y: corner.y + 50 * zoom + 4 }
  async function drop(name: string, x: number, y: number) {
    const b = (await rail
      .getByRole('button', { name, exact: true })
      .boundingBox())!
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 12 })
    await expect(page.locator('.component-drag-preview')).toBeVisible()
    await page.mouse.up()
  }
  await drop('矩形', center.x, center.y)
  await expect(page.getByRole('group', { name: '选中对象' })).toBeVisible()
  const overlay = page.locator('.scene-interaction-overlay')
  const handle = () =>
    overlay.evaluate((node: HTMLCanvasElement, p) => {
      const r = node.getBoundingClientRect(),
        scale = node.width / r.width
      const x0 = Math.round((p.x - r.x - 8) * scale),
        y0 = Math.round((p.y - r.y - 8) * scale)
      const side = Math.round(16 * scale)
      const ink = node.getContext('2d')!.getImageData(x0, y0, side, side).data
      let x = 0,
        y = 0,
        n = 0
      for (let i = 0; i < ink.length; i += 4) {
        if (
          ink[i + 3] > 240 &&
          ink[i] > 245 &&
          ink[i + 1] > 245 &&
          ink[i + 2] > 245
        ) {
          x += (i / 4) % side
          y += Math.floor(i / 4 / side)
          n++
        }
      }
      return n
        ? { x: r.x + (x0 + x / n) / scale, y: r.y + (y0 + y / n) / scale }
        : null
    }, corner)
  await expect.poll(handle).not.toBeNull()
  const grab = (await handle())!
  expect(
    await page.evaluate(
      (p) => !!document.elementFromPoint(p.x, p.y)?.closest('[data-mind-map]'),
      grab,
    ),
  ).toBe(true)
  await page.mouse.move(grab.x, grab.y)
  await page.mouse.down()
  await page.mouse.move(grab.x + 70, grab.y - 34, { steps: 10 })
  await page.mouse.up()
  await expect.poll(handle).toBeNull()
  await expect(face).toHaveAttribute('class', /mind-map-face/)
  const after = (await face.boundingBox())!
  expect(Math.abs(after.x - box.x) + Math.abs(after.y - box.y)).toBeLessThan(2)
  await drop('思维导图', 850, 210)
  await page.getByLabel('主题名称').fill('拖放位置')
  await page.getByRole('button', {name:'画布页菜单'}).click()
  await expect
    .poll(async () => {
      const map = (await page
        .getByRole('treeitem', { name: '拖放位置', exact: true })
        .locator('.mind-map-face')
        .boundingBox())!
      return Math.max(
        Math.abs(map.x + map.width / 2 - 850),
        Math.abs(map.y + map.height / 2 - 210),
      )
    })
    .toBeLessThan(3)
})

test('鼠标模式拖动空白平移，Shift 拖过节点边缘仍可框选', async ({ page }) => {
  await page.goto('/#canvas')
  const view = page.getByRole('group', { name: '视图控制' })
  await view.getByRole('button', { name: '输入方式' }).click()
  await page.getByRole('menuitemradio', { name: /鼠标/ }).click()
  const leaf = page.getByRole('treeitem', { name: '反馈细节', exact: true })
  const face = leaf.locator('.mind-map-face')
  await face.click({ trial: true })
  const before = (await face.boundingBox())!
  await page.mouse.move(670, 110)
  await page.mouse.down()
  await page.mouse.move(703, 130, { steps: 9 })
  await page.mouse.up()
  const after = (await face.boundingBox())!
  expect(Math.abs(after.x - before.x - 33)).toBeLessThan(2)
  expect(Math.abs(after.y - before.y - 20)).toBeLessThan(2)
  // Start beyond the folded-child badge and touch only the right end of the face.
  await page.mouse.move(after.x + after.width + 40, after.y + after.height + 14)
  await page.keyboard.down('Shift')
  await page.mouse.down()
  await page.mouse.move(after.x + after.width - 3, after.y + after.height / 2, {
    steps: 9,
  })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(leaf).toHaveAttribute('aria-selected', 'true')
  await expect(
    page.getByRole('treeitem', { name: '空间布局', exact: true }),
  ).toHaveAttribute('aria-selected', 'false')
})

test('按下后层的便签时抬起，拖放和刷新后仍在最前面', async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function(value, ...args) {
      if (this.name === 'boards' && value.snapshot?.excalidraw) {
        const scene = value.snapshot.excalidraw
        const elements = scene.scenes[scene.pageId].elements
        ;(window as any).paperStack = elements.filter((e: any) =>
          !e.isDeleted && e.customData?.rightoo?.shape?.type === 'note' && !e.containerId
        ).map((e: any) => ({
          text: elements.find((label: any) => !label.isDeleted && label.containerId === e.id)?.text,
          x: e.x,
        }))
      }
      return put.call(this, value, ...args)
    }
  })
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await page.getByRole('button', {name:'画布页菜单'}).click()
  await page.getByRole('button', { name: '新建画布页' }).click()
  await page.getByLabel('画布页名称').fill('桌面')
  await page.getByRole('button', { name: '创建画布页', exact: true }).click()
  await expect(page.locator('.board-title')).toContainText('桌面')
  const note = page.getByRole('navigation', { name: '画布工具' }).getByRole('button', { name: '便签', exact: true })
  const stack = () => page.evaluate(() => (window as any).paperStack as {text: string; x: number}[] || [])
  for (const [x, name] of [[680,'甲'], [770,'乙']] as const) {
    const box = (await note.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(x, 440, { steps: 8 })
    await page.mouse.up()
    await page.locator('textarea.excalidraw-wysiwyg').fill(name)
    await page.keyboard.press('Escape')
  }
  await expect.poll(async () => (await stack()).map(n => n.text)).toEqual(['甲','乙'])
  const initial = (await stack())[0].x
  await page.mouse.click(1100, 610)
  await page.mouse.move(640, 445)
  await page.mouse.down()
  await expect(page.locator('[data-canvas-paper-material]')).toHaveAttribute('data-paper-lift', 'raised')
  await page.mouse.move(685, 454, { steps: 7 })
  await page.mouse.up()
  await expect.poll(async () => (await stack()).map(n => n.text)).toEqual(['乙','甲'])
  await expect.poll(async () => (await stack())[1].x).toBeGreaterThan(initial + 30)
  await expect(page.locator('[data-canvas-paper-material]')).toHaveAttribute('data-paper-lift', 'resting')
  await page.reload()
  await page.waitForFunction(() => !!(window as any).thinkshaper?.workspace)
  await page.locator('canvas.interactive').waitFor()
  await page.mouse.click(732, 445)
  await page.getByRole('button', { name: '放大查看' }).click()
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('甲')
})

test('双指捏合以指间位置为中心，跟随移动并保留最终比例', async ({ page }) => {
  await page.goto('/#canvas')
  const root = page
    .getByRole('treeitem', { name: '体验设计', exact: true })
    .locator('rect')
    .first()
  await root.waitFor()
  await page.getByTitle('恢复 100%').click()
  await expect(page.locator('.zoom-value')).toHaveText('100%')
  // Measure the gesture against the settled topic, after its entrance transition.
  await root.evaluate(async face => {
    await new Promise(requestAnimationFrame)
    const topic = face.closest('.mind-map-topic')!
    await Promise.allSettled(topic.getAnimations().map(animation => animation.finished))
  })
  const b = (await root.boundingBox())!
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2
  const preview = await root.evaluate(
    (root, { x, y }) => {
      const el = document.querySelector('canvas.interactive')!
      const gesture = (type: string, scale: number, dx: number, dy: number) => {
        const e = new Event(type, { bubbles: true, cancelable: true })
        Object.assign(e, { scale, clientX: x + dx, clientY: y + dy })
        el.dispatchEvent(e)
      }
      gesture('gesturestart', 1, 0, 0)
      gesture('gesturechange', 1.2, 12, 8)
      const box = root.getBoundingClientRect()
      const result = {
        cached: !!document.querySelector('[data-camera-preview] canvas.static'),
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
      }
      gesture('gesturechange', 1.4, 30, 20)
      gesture('gestureend', 1.4, 30, 20)
      return result
    },
    { x, y },
  )
  expect(preview.cached).toBe(true)
  expect(Math.abs(preview.x - x - 12)).toBeLessThan(1)
  expect(Math.abs(preview.y - y - 8)).toBeLessThan(1)
  await expect(page.locator('[data-camera-preview]')).toHaveCount(0)
  await expect(page.locator('.zoom-value')).toHaveText('140%')
  const after = (await root.boundingBox())!
  expect(Math.abs(after.x + after.width / 2 - x - 30)).toBeLessThan(1)
  expect(Math.abs(after.y + after.height / 2 - y - 20)).toBeLessThan(1)
})

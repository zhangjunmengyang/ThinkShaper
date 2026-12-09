import { expect, test, type Page } from '@playwright/test'

async function drag(page: Page, x: number, y: number, dx: number, dy: number) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 10 })
  await page.mouse.up()
}

for (const mode of ['trackpad', 'mouse']) {
  test('按鼠标落点拖动区域、区域标题和跨边界便签 · ' + mode, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem('thinkshaper-input', value), mode)
    await page.goto('/#canvas')
    await page.getByRole('tree', { name: '体验设计' }).waitFor()
    await page.getByRole('button', {name:'画布页菜单'}).click()
    await page.getByRole('button', { name: '新建画布页' }).click()
    await page.getByLabel('画布页名称').fill('区域落点测试')
    await page.getByRole('button', { name: '创建画布页', exact: true }).click()
    await expect(page.locator('.board-title')).toContainText('区域落点测试')
    const rail = page.getByRole('navigation', { name: '画布工具' })
    const region = rail.getByRole('button', { name: '区域', exact: true })
    const note = rail.getByRole('button', { name: '便签', exact: true })
    const selected = page.getByRole('group', { name: '选中对象' })
    const titles = page.locator('[data-region-title]')
    const title = titles.first()
    const titleX = async () => (await title.boundingBox())?.x
    async function dropNote(x: number, y: number, text: string) {
      const b = (await note.boundingBox())!
      const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
      await drag(page, from.x, from.y, x - from.x, y - from.y)
      await page.locator('textarea.excalidraw-wysiwyg').fill(text)
      await page.keyboard.press('Escape')
    }
    // Create the notes first: the frame has higher scene order but its material
    // is visibly behind both the crossing note and the note fully inside it.
    await dropNote(915, 245, '跨边界')
    await dropNote(890, 450, '区域内')
    await region.click()
    await drag(page, 640, 250, 460, 340)
    await expect(titles).toHaveCount(1)
    await expect(selected).toContainText('区域')
    const initial = (await titleX())!

    // Grab the portion inside the frame, immediately after selecting the frame.
    await drag(page, 916, 273, 48, -8)
    await expect(selected).toContainText('便签')
    await expect.poll(titleX).toBe(initial)
    // The second grab starts on the moved note, beyond its former right edge,
    // this time outside the region. Its first move must have really occurred.
    await title.click()
    await expect(selected).toContainText('区域')
    await drag(page, 1031, 220, -48, 8)
    await expect(selected).toContainText('便签')
    await expect.poll(titleX).toBe(initial)

    await title.click()
    await drag(page, 886, 455, 25, 20)
    await expect(selected).toContainText('便签')
    await expect.poll(titleX).toBe(initial)
    // Unselected region material is an object surface. Its empty face moves it.
    await page.mouse.click(1160, 605)
    await drag(page, 690, 545, 35, 12)
    await expect(selected).toContainText('区域')
    await expect.poll(titleX).toBeCloseTo(initial + 35, 0)
    // Arming the region tool leaves existing labels and their content draggable.
    await region.click()
    const b = (await title.boundingBox())!
    await drag(page, b.x + b.width / 2, b.y + b.height / 2, 30, 16)
    await expect(titles).toHaveCount(1)
    await expect.poll(titleX).toBeCloseTo(initial + 65, 0)
    // The actual title can sit on top of a note. Grabbing the visible letters
    // moves the frame; grabbing the exposed paper beside them moves the note.
    const label = (await title.boundingBox())!
    await dropNote(label.x + 18, label.y - 22, '标题旁')
    await drag(page, label.x + label.width / 2, label.y + label.height / 2, 18, 10)
    await expect.poll(titleX).toBeCloseTo(initial + 83, 0)
    await drag(page, label.x - 20, label.y - 12, -30, -12)
    await expect(selected).toContainText('便签')
    await expect.poll(titleX).toBeCloseTo(initial + 83, 0)
    await region.click()
    await drag(page, 975, 490, -22, 14)
    await expect(selected).toContainText('便签')
    await expect(titles).toHaveCount(1)
    await expect.poll(titleX).toBeCloseTo(initial + 83, 0)
    // Starting on genuinely empty canvas still draws a new region.
    await region.click()
    await drag(page, 1230, 350, 90, 85)
    await expect(titles).toHaveCount(2)
  })
}

test('区域工具下从导图主题按下可以直接移动导图', async ({ page }) => {
  await page.goto('/#canvas')
  const face = page.getByRole('treeitem', { name: '体验设计', exact: true }).locator('.mind-map-face')
  await face.click({ trial: true })
  await page.getByRole('button', { name: '区域', exact: true }).click()
  const before = (await face.boundingBox())!
  await drag(page, before.x + before.width / 2, before.y + before.height / 2, -57, 34)
  await expect.poll(async () => {
    const after = (await face.boundingBox())!
    return Math.max(Math.abs(after.x - before.x + 57), Math.abs(after.y - before.y - 34))
  }).toBeLessThan(1.5)
  await expect(page.locator('[data-region-title]')).toHaveCount(0)
})

test('三层区域可在画布创建、整组移动，并按同一目录重新打开', async ({page}) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', {name:'体验设计'}).waitFor()
  await page.getByRole('button', {name:'画布页菜单'}).click()
  await page.getByRole('button', {name:'新建画布页'}).click()
  await page.getByLabel('画布页名称').fill('多级区域')
  await page.getByRole('button',{name:'创建画布页',exact:true}).click()
  await expect(page.locator('.board-title')).toContainText('多级区域')
  const rail = page.getByRole('navigation',{name:'画布工具'})
  const region = rail.getByRole('button',{name:'区域',exact:true})
  await region.click()
  await drag(page, 540, 210, 690, 480)
  await region.click()
  await drag(page, 620, 290, 510, 320)
  const placeTool = async (name: string, x: number, y: number) => {
    const b = (await rail.getByRole('button',{name,exact:true}).boundingBox())!
    const fromX = b.x + b.width/2, fromY = b.y + b.height/2
    await drag(page, fromX, fromY, x - fromX, y - fromY)
  }
  await placeTool('区域',880,450)
  const titles = page.locator('[data-region-title]')
  await expect(titles).toHaveCount(3)
  await placeTool('便签',880,450)
  await page.locator('textarea.excalidraw-wysiwyg').fill('访谈摘录')
  await page.keyboard.press('Escape')
  const paths = () => page.evaluate(async () => (await (window as any).thinkshaper.workspace().list()).items.map((e: any) => e.path))
  const path = '区域/区域/区域/访谈摘录.md'
  await expect.poll(paths).toContain(path)

  const labels = await titles.evaluateAll(els => els.map(el => {
    const r = el.getBoundingClientRect()
    return {id:el.getAttribute('data-region-title'), x:r.x+r.width/2, y:r.y+r.height/2}
  }).sort((a,b) => a.y-b.y))
  await drag(page, labels[0].x, labels[0].y, 55, 36)
  for (const label of labels) {
    const el = page.locator('[data-region-title="'+label.id+'"]')
    await expect.poll(async () => { const b = (await el.boundingBox())!; return b.x+b.width/2 }).toBeCloseTo(label.x+55,0)
  }
  // A grab near the right edge of the moved paper would hit bare region at
  // the original position. This also checks that the leaf follows its ancestors.
  await page.mouse.click(1010,488)
  await expect(page.getByRole('group',{name:'选中对象'})).toContainText('便签')
  await expect.poll(paths).toContain(path)
  await page.reload()
  await expect(titles).toHaveCount(3)
  await expect.poll(paths).toContain(path)
  const innerTitle = page.locator('[data-region-title="'+labels[2].id+'"]')
  async function moveInner(dx:number, dy:number) {
    const b = (await innerTitle.boundingBox())!
    await drag(page, b.x+b.width/2, b.y+b.height/2, dx, dy)
  }
  await moveInner(0, -240)
  await expect.poll(async () => (await paths()).find((p:string) => p.endsWith('/访谈摘录.md'))?.split('/').length).toBe(2)
  await moveInner(0, 240)
  await expect.poll(paths).toContain(path)
  await page.getByRole('navigation',{name:'工作区导航'}).getByRole('button',{name:'画布文件夹'}).click()
  const folder = page.locator('.file-tree-page')
  for (let depth=0; depth<3; depth++) await folder.getByRole('button',{name:'区域',exact:true}).nth(depth).click()
  await folder.getByRole('button',{name:'访谈摘录.md',exact:true}).click()
  await expect(page.getByRole('dialog').getByRole('textbox',{name:'便签标题'})).toHaveText('访谈摘录')
})

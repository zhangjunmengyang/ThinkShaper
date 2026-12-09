import { expect, test } from '@playwright/test'

test('背景随画布页保存，副本继承颜色，换页不串色', async ({ page }) => {
  await page.goto('/#canvas')
  const canvas = page.locator('.canvas-engine')
  const menu = page.getByRole('button', { name: '画布页菜单' })
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const original = page.url()
  await menu.click()
  await page.getByTitle('画布背景 · 雾蓝').click()
  await expect(canvas).toHaveCSS('background-color', 'rgb(227, 238, 251)')
  await expect(page.getByTitle('画布背景 · 雾蓝')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: '创建副本' }).click()
  await expect(menu).toContainText('副本')
  await expect(canvas).toHaveCSS('background-color', 'rgb(227, 238, 251)')
  await menu.click()
  const field = page.getByLabel('画布背景色值')
  await field.fill('abc')
  await field.press('Enter')
  await expect(canvas).toHaveCSS('background-color', 'rgb(170, 187, 204)')
  await field.fill('无效')
  await field.press('Enter')
  await expect(field).toHaveValue('#AABBCC')
  await page.reload()
  await expect(canvas).toHaveCSS('background-color', 'rgb(170, 187, 204)')
  await menu.click()
  await page.getByTitle('画布背景 · 默认').click()
  await expect(canvas).toHaveCSS('background-color', 'rgb(246, 246, 247)')
  await page.reload()
  await expect(canvas).toHaveCSS('background-color', 'rgb(246, 246, 247)')
  await page.goto(original)
  await expect(canvas).toHaveCSS('background-color', 'rgb(227, 238, 251)')
})

test('右键自定义背景，复制 PNG 和 SVG 使用同一底色', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperties(navigator.clipboard, {
      write: {
        value: async ([item]: ClipboardItem[]) => {
          const bitmap = await createImageBitmap(
            await item.getType('image/png'),
          )
          const context = document.createElement('canvas').getContext('2d')!
          context.drawImage(bitmap, 0, 0)
          bitmap.close()
          document.documentElement.dataset.png = Array.from(
            context.getImageData(0, 0, 1, 1).data,
          ).join(',')
        },
      },
      writeText: {
        value: async (svg: string) => {
          const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
          document.documentElement.dataset.svg =
            doc.documentElement.firstElementChild?.getAttribute('fill') || ''
        },
      },
    })
  })
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const blank = () => page.mouse.click(950, 700, { button: 'right' })
  await blank()
  await page.getByLabel('自定义画布背景').fill('#233246')
  await expect(page.locator('.canvas-engine')).toHaveCSS(
    'background-color',
    'rgb(35, 50, 70)',
  )
  await expect(page.getByLabel('画布背景色值')).toHaveValue('#233246')
  const copy = async (type: string) => {
    await page.getByRole('menuitem', { name: '复制为…' }).hover()
    await page.getByRole('menuitem', { name: '复制为 ' + type }).click()
  }
  await copy('PNG')
  await expect(page.locator('html')).toHaveAttribute('data-png', '35,50,70,255')
  await blank()
  await copy('SVG')
  await expect(page.locator('html')).toHaveAttribute(
    'data-svg',
    'rgb(35, 50, 70)',
  )
})

test('窄窗下画布页菜单和右键菜单可见全部色块', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 420 })
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await page.getByRole('button', { name: '画布页菜单' }).click()
  const palette = page.getByRole('group', { name: '画布背景' })
  const fits = () =>
    palette.evaluate((el) => {
      const box = el.getBoundingClientRect()
      return [...el.querySelectorAll('i')].every((s) => {
        const rect = s.getBoundingClientRect()
        return (
          rect.left >= box.left &&
          rect.right <= box.right &&
          rect.bottom <= innerHeight
        )
      })
    })
  await expect.poll(fits).toBe(true)
  await page.keyboard.press('Escape')
  await page.mouse.click(450, 355, { button: 'right' })
  await expect(palette).toBeVisible()
  await expect.poll(fits).toBe(true)
  await page.getByTitle('画布背景 · 暖杏').click()
  await expect(page.locator('.canvas-engine')).toHaveCSS(
    'background-color',
    'rgb(250, 241, 223)',
  )
})

test('另一窗口收到同页的背景变更，当前视角与内容保持不变', async ({
  page,
  context,
}) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const other = await context.newPage()
  await other.goto(page.url())
  const topic = other.getByRole('treeitem', { name: '体验设计', exact: true })
  await topic.locator('.mind-map-face').click({ trial: true })
  await other.evaluate(() => document.fonts.ready.then(() => undefined))
  const before = await topic.boundingBox()
  await page.getByRole('button', { name: '画布页菜单' }).click()
  await page.getByTitle('画布背景 · 薄荷').click()
  await expect(other.locator('.canvas-engine')).toHaveCSS(
    'background-color',
    'rgb(226, 241, 232)',
  )
  expect(await topic.boundingBox()).toEqual(before)
})

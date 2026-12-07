import { test, expect } from '@playwright/test'
test('吸附排序、跨导图移动整支、一次撤销', async ({ page }) => {
  await page.goto('/')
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
  await page.getByRole('button', { name: '导出', exact: true }).click()
  await page.getByRole('button', { name: '导出', exact: true }).click()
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
  await page.getByRole('button', { name: '撤销', exact: true }).click()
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
  await page.goto('/')
  const root = page
    .getByRole('treeitem', { name: '体验设计', exact: true })
    .locator('rect')
  await root.click()
  await expect
    .poll(() => page.evaluate(() => (window as any).boardWrites))
    .toBe(1)
  await root.click()
  await page.mouse.wheel(0, 50)
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => (window as any).boardWrites)).toBe(1)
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

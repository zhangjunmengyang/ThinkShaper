import { test, expect } from '@playwright/test'

test('主题右键与幕布快捷键共享同一棵树，刷新后恢复', async ({ page }) => {
  await page.goto('/#canvas')
  const topic = (name: string) =>
    page.getByRole('treeitem', { name, exact: true }).locator('rect')
  const action = (name: string) => page.getByRole('menuitem', { name })
  await topic('交互节奏').click({ button: 'right' })
  await action('折叠分支').click()
  await expect(topic('创建与展开')).toHaveCount(0)
  await topic('交互节奏').click({ button: 'right' })
  await action('展开分支').click()
  await topic('创建与展开').click()
  await page.keyboard.press('Tab')
  await page.getByLabel('主题名称').fill('分支手感')
  await page.getByRole('button', {name:'画布页菜单'}).click()
  await page.getByRole('button', {name:'画布页菜单'}).click()
  await expect(topic('分支手感')).toBeVisible()
  await page.reload()
  await topic('分支手感').click({ button: 'right' })
  await action('整张导图').hover()
  await action('查看大纲文件').click()
  await expect(page.getByRole('dialog',{name:'文档视图'})).toContainText('分支手感')
})

test('资料预览、生成和版本副本保留可编辑的大纲', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await page.getByRole('button', { name: '整理资料', exact: true }).click()
  await page.getByRole('button', { name: '用一份示例试试' }).click()
  await page.getByRole('button', { name: '预览大纲' }).click()
  const draft = page.getByLabel('大纲草稿')
  await draft.fill(
    (await draft.inputValue()).replace('一次好的访谈', '访谈计划'),
  )
  await page.getByRole('button', { name: '生成大纲和导图' }).click()
  await expect(page.getByRole('tree', { name: '访谈计划' })).toBeVisible()
  await page.locator('button[title="画布文件夹"]').click()
  await page.getByRole('button', { name: '版本历史' }).click()
  await page.getByPlaceholder('版本名称（可选）').fill('初稿')
  await page.getByRole('button', { name: '保存版本' }).click()
  await page.getByRole('button', { name: '打开副本' }).click()
  await expect(page.locator('.board-title')).toContainText('初稿')
  await expect(page.getByRole('tree', { name: '访谈计划' })).toBeVisible()
})

test('收起会话保留草稿，卡片和导图使用当前的视觉样式', async ({ page }) => {
  await page.goto('/#canvas')
  await expect(page.locator('.map-object')).toHaveCount(1)
  await expect(
    page.locator('[data-paper-pins], [data-canvas-paper-pins]'),
  ).toHaveCount(0)
  await page.getByLabel('画布对话输入').fill('继续这个想法')
  const minimize = page.getByRole('button', { name: '收起对话' })
  await expect(minimize.locator('svg.lucide-minus')).toHaveCount(1)
  await minimize.click()
  await page.locator('button[title="画布对话"]').click()
  await expect(page.getByLabel('画布对话输入')).toHaveValue('继续这个想法')
})

test('工作区导航、画布工具和视图控制在桌面与小窗口各自独立', async ({
  page,
}) => {
  for (const [width, height] of [
    [1360, 820],
    [390, 667],
    [760, 430],
  ]) {
    await page.setViewportSize({ width, height })
    await page.goto('/#canvas')
    await page.getByRole('tree', { name: '体验设计' }).waitFor()
    const rail = page.getByRole('navigation', { name: '画布工具' })
    const bounds = (await rail.boundingBox())!
    expect(bounds.x).toBeGreaterThan(width * 0.7)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(height)
    expect(bounds.width).toBeLessThanOrEqual(48)
    for (const label of [
      '便签',
      '思维导图',
      '添加文件',
      '整理资料',
      '文字',
      '矩形',
      '连线',
      '区域',
      '自由画笔',
      '橡皮擦',
    ])
      await expect(
        rail.getByRole('button', { name: label, exact: true }),
      ).toBeVisible()
    for (const label of [
      '选择',
      '移动画布',
      '撤销',
      '重做',
      '导出',
      '快捷键',
      '更多操作',
    ])
      await expect(
        rail.getByRole('button', { name: label, exact: true }),
      ).toHaveCount(0)
    const nav = page.getByRole('navigation', { name: '工作区导航' }),
      view = page.getByRole('group', { name: '视图控制' })
    await expect(nav.getByRole('button')).toHaveCount(2)
    expect((await nav.boundingBox())!.x).toBeLessThan(25)
    for (const bar of [nav, rail]) {
      const buttons = await bar.getByRole('button').evaluateAll((elements) =>
        elements.map((el) => {
          const r = el.getBoundingClientRect()
          return { x: r.x, y: r.y, height: r.height }
        }),
      )
      expect(
        Math.max(...buttons.map((b) => b.x)) -
          Math.min(...buttons.map((b) => b.x)),
      ).toBeLessThan(1)
      for (let i = 1; i < buttons.length; i++)
        expect(buttons[i].y).toBeGreaterThan(
          buttons[i - 1].y + buttons[i - 1].height,
        )
    }
    await expect(nav.getByRole('button', { name: '画布文件夹' })).toHaveCount(1)
    await expect(rail.getByRole('button', { name: '放大' })).toHaveCount(0)
    const viewBox = (await view.boundingBox())!
    expect(Math.abs(viewBox.x + viewBox.width / 2 - width / 2)).toBeLessThan(2)
    await rail.getByRole('button', { name: '自由画笔' }).click()
    await expect(rail.getByRole('button', { name: '自由画笔' })).toHaveClass(
      /active/,
    )
    await rail.getByRole('button', { name: '思维导图' }).click()
    await page.getByLabel('主题名称').fill('右栏导图' + width)
    await page.getByLabel('主题名称').press('Enter')
    await expect(
      page.getByRole('tree', { name: '右栏导图' + width }),
    ).toHaveCount(1)
    await view.getByRole('button', { name: '沉浸模式' }).click()
    await expect(rail).toHaveCount(0)
    await view.getByRole('button', { name: '退出沉浸' }).click()
    await expect(
      view
        .getByRole('button', { name: '定位画布' })
        .locator('svg.lucide-locate-fixed'),
    ).toHaveCount(1)
    await page.keyboard.press('Escape')
  }
})

test('触控板滚动平移，鼠标滚轮缩放并保留输入偏好', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const control = page.getByRole('group', { name: '视图控制' }),
    zoom = control.getByTitle('恢复 100%')
  await control.getByRole('button', { name: '输入方式' }).click()
  await page.getByRole('menuitemradio', { name: /触控板/ }).click()
  const before = await zoom.innerText()
  const topic = page.getByRole('treeitem', { name: '体验设计', exact: true })
  const rect = (await topic.boundingBox())!
  await page.mouse.move(830, 603)
  await page.mouse.wheel(10, 70)
  await expect
    .poll(async () => Math.round((await topic.boundingBox())!.y))
    .not.toBe(Math.round(rect.y))
  await expect(zoom).toHaveText(before)
  await control.getByRole('button', { name: '输入方式' }).click()
  await page.getByRole('menuitemradio', { name: /鼠标/ }).click()
  await page.mouse.move(830, 603)
  await page.mouse.wheel(0, 70)
  await expect(zoom).not.toHaveText(before)
  await page.reload()
  await control.getByRole('button', { name: '输入方式' }).click()
  await expect(
    page.getByRole('menuitemradio', { name: /鼠标/ }),
  ).toHaveAttribute('aria-checked', 'true')
})

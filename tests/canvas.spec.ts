import { test, expect } from '@playwright/test'

test('主题右键与幕布快捷键共享同一棵树，刷新后恢复', async ({ page }) => {
  await page.goto('/')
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
  await page.locator('.board-title').click()
  await page.locator('.board-title').click()
  await expect(page.getByText('已存到本机')).toBeVisible()
  await page.reload()
  await topic('分支手感').click({ button: 'right' })
  await action('整张导图').hover()
  await action('查看大纲文件').click()
  await expect(page.locator('.file-body')).toContainText('分支手感')
})

test('资料预览、生成和版本副本保留可编辑的大纲', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await page.locator('button[title="整理资料"]').click()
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
  await page.goto('/')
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

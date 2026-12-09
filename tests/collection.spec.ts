import { test, expect } from '@playwright/test'

test('剪藏先选归属，移动后只在新项目可见，文件夹和画布可以接着用', async ({
  page,
}) => {
  await page.goto('/?clip=https%3A%2F%2Fexample.org%2Fdesign&title=设计参考')
  const nav = page.getByRole('navigation', { name: '产品导航' })
  await expect(nav.getByRole('button', { name: '见闻' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  const scope = page.getByLabel('保存位置')
  await expect(scope).toHaveValue('inbox')
  const name = '剪藏参考 ' + Date.now()
  await expect(page.getByLabel('资料链接')).toHaveValue(
    'https://example.org/design',
  )
  await page.getByLabel('见闻标题').fill(name)
  await page.getByRole('button', { name: '收藏见闻' }).click()
  const entry = page.getByRole('button', { name: new RegExp(name) })
  await expect(entry).toBeVisible()
  await scope.selectOption({ label: '体验设计手记' })
  await expect(entry).toHaveCount(0)
  await scope.selectOption('inbox')
  await entry.click()
  await page
    .getByRole('combobox', { name: '移动到' })
    .selectOption({ label: '体验设计手记' })
  const id = await scope.inputValue()
  expect(id).not.toBe('inbox')
  await expect(entry).toBeVisible()
  await scope.selectOption('inbox')
  await expect(entry).toHaveCount(0)
  await nav.getByRole('button', { name: '画布', exact: true }).click()
  await page.getByRole('button',{name:/体验设计手记.*页/}).click()
  await page.locator('.canvas-row').filter({hasText:'体验设计手记'}).click()
  await page
    .getByRole('navigation', { name: '工作区导航' })
    .getByRole('button', { name: '画布文件夹' })
    .click()
  await page.getByRole('button', { name: '画布见闻', exact: true }).click()
  await page.getByRole('button', { name, exact: true }).click()
  const doc = page.locator('.docked-find')
  await expect(doc.getByRole('heading', { name, exact: true })).toBeVisible()
  await expect(
    doc.getByRole('link', { name: 'https://example.org/design' }),
  ).toHaveAttribute('href', 'https://example.org/design')
  await doc.getByRole('button', { name: '放到画布页' }).click()
  await expect(doc).toHaveCount(0)
  await page.reload()
  await nav.getByRole('button', { name: '见闻' }).click()
  await expect(scope).toHaveValue(id)
  await expect(entry).toBeVisible()
  await scope.selectOption('inbox')
  await expect(entry).toHaveCount(0)
})

test('闪念、文件剪藏、提取与搜索沿用选择的位置', async ({ page }) => {
  await page.goto('/#canvas')
  const nav = page.getByRole('navigation', { name: '产品导航' })
  await nav.getByRole('button', { name: '闪念' }).click()
  const note = '测试闪念 ' + Date.now()
  await page.getByLabel('闪念内容').fill(note)
  await page.getByLabel('闪念内容').press('Control+Enter')
  await expect(
    page.getByRole('button', { name: new RegExp(note) }),
  ).toBeVisible()
  await page.reload()
  await expect(
    page.getByRole('button', { name: new RegExp(note) }),
  ).toBeVisible()
  await nav.getByRole('button', { name: '画布', exact: true }).click()
  await page.getByRole('button',{name:/体验设计手记.*页/}).click()
  await page.locator('.canvas-row').filter({hasText:'体验设计手记'}).click()
  await nav.getByRole('button', { name: '见闻' }).click()
  const scope = page.getByLabel('保存位置')
  const project = await scope.inputValue()
  expect(project).not.toBe('inbox')
  const title = '输入样本' + Date.now() + '.md'
  await page.getByRole('button', { name: '文件', exact: true }).click()
  await page
    .getByLabel('选择见闻原件')
    .setInputFiles({
      name: title,
      mimeType: 'text/markdown',
      buffer: Buffer.from('可检索文字：设计画板'),
    })
  await page.getByRole('button', { name: '收藏见闻' }).click()
  await page
    .locator('.capture-list')
    .getByRole('button', { name: new RegExp(title) })
    .click()
  await page.getByRole('button', { name: '提取文件正文' }).click()
  await expect(page.locator('.capture-extracted')).toContainText('可检索文字')
  await page.getByRole('button', { name: '返回列表' }).click()
  await page.getByLabel('搜索见闻').fill('可检索文字')
  await expect(
    page.getByRole('button', { name: new RegExp(title) }),
  ).toBeVisible()
  const unscoped = await page.request.get('/api/collection?kind=find')
  expect(unscoped.status()).toBe(400)
})

test('剪藏中创建项目，Agent 只读所属项目，移动后旧引用失效', async ({
  page,
}) => {
  await page.goto('/#canvas')
  const nav = page.getByRole('navigation', { name: '产品导航' })
  await nav.getByRole('button', { name: '见闻' }).click()
  await page.getByRole('button', { name: '文章', exact: true }).click()
  await page
    .getByRole('textbox', { name: '文章原文' })
    .fill('对齐基线\n\n观察表格行内的图标。')
  const scope = page.getByLabel('保存位置')
  const a = await scope.inputValue()
  await scope.selectOption('new')
  const name = '组件调研 ' + Date.now()
  await page.getByLabel('新画布名称').fill(name)
  await page.getByRole('button', { name: '创建', exact: true }).click()
  await expect(scope).not.toHaveValue(a)
  const b = await scope.inputValue()
  await page.getByRole('button', { name: '收藏见闻' }).click()
  await page
    .locator('.capture-list')
    .getByRole('button', { name: /对齐基线/ })
    .click()
  await page.getByRole('button', { name: '放到画布页' }).click()
  await expect(page.locator('.board-title')).toContainText(name)
  const ref = await page.evaluate(async () => {
    const tools = (window as any).thinkshaper.workspace()
    const folder = await tools.list()
    if (!folder.items.some((i: any) => i.ref === 'finds:'))
      throw Error('missing folder')
    const index = await tools.list({ path: 'finds:' })
    const ref = index.items[0].ref
    const data = await tools.read({ path: ref, scope: 'lines' })
    if (!data.content.includes('表格行内的图标')) throw Error('missing source')
    return ref
  })
  await nav.getByRole('button', { name: '见闻' }).click()
  await page
    .locator('.capture-list')
    .getByRole('button', { name: /对齐基线/ })
    .click()
  await page.getByLabel('移动到').selectOption(a)
  await expect(scope).toHaveValue(a)
  const previous = await page.request.get(
    '/api/collection/' + ref.slice(6) + '?scope=' + b,
  )
  expect(previous.status()).toBe(404)
  const blocked = await page.evaluate(async (ref) => {
    try {
      await (window as any).thinkshaper.workspace().read({ path: ref })
      return false
    } catch {
      return true
    }
  }, ref)
  expect(blocked).toBe(true)
  await nav.getByRole('button', {name:'画布',exact:true}).click()
  await expect(page.getByRole('main',{name:'画布总览'})).toBeVisible()
  await expect(page.locator('.project-card').filter({hasText:'体验设计手记'})).toBeVisible()
})

import { expect, test } from '@playwright/test'
import { outlineText, replaceBranchMarkdown } from '../src/topic-document'

test('同名子节点换序后仍指向各自的文档', () => {
  const original = [
    { id: 'r', parent: null, title: '总览' },
    { id: 'a', parent: 'r', title: '甲' },
    { id: 'b', parent: 'r', title: '乙' },
    { id: 'c', parent: 'a', title: '记录', body: '甲正文' },
    { id: 'd', parent: 'b', title: '记录', body: '乙正文' },
  ]
  const next = replaceBranchMarkdown(
    original,
    'r',
    '# 总览\n- 乙\n  - 记录\n    > 乙正文\n- 甲\n  - 记录\n    > 甲正文',
  )
  expect(outlineText(next, 'd')).toBe('# 记录\n> 乙正文')
  expect(next.find((t) => t.id === 'c')?.parent).toBe('a')
})

test('从子节点切换文档与导图，在两种视图修改同一支', async ({ page }) => {
  await page.goto('/')
  const node = (name: string) =>
    page.getByRole('treeitem', { name, exact: true })
  await node('交互节奏').locator('.mind-map-face').click()
  const topic = await node('交互节奏').getAttribute('data-topic')
  const child = await node('创建与展开').getAttribute('data-topic')
  await page.getByRole('button', { name: '文档视图', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '文档视图' })
  await expect(dialog.getByRole('heading', { name: '交互节奏' })).toBeVisible()
  await expect(dialog.getByText('反馈细节')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Markdown', exact: true }).click()
  const source = dialog.getByRole('textbox', { name: 'Markdown 源文' })
  await expect(source).toHaveValue('# 交互节奏\n- 创建与展开\n- 拖动与吸附')
  await source.fill(
    '# 交互手感\n> **按下**便签，再拖动。\n- 创建与展开\n- 拖动与吸附\n  - 保留顺序',
  )
  await dialog.getByRole('button', { name: '完成编辑' }).click()
  await expect(
    dialog.locator('strong').filter({ hasText: '按下' }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: '思维导图', exact: true }).click()
  await expect(node('交互手感')).toHaveAttribute('data-topic', topic!)
  await expect(node('创建与展开')).toHaveAttribute('data-topic', child!)
  await expect(node('反馈细节')).toBeVisible()
  await page.reload()
  await node('创建与展开').locator('.mind-map-face').click()
  await page.keyboard.press('Space')
  await page.getByLabel('主题名称').fill('新建与展开')
  await page.getByLabel('主题名称').press('Enter')
  await node('交互手感').locator('.mind-map-face').click({ button: 'right' })
  await page.getByRole('menuitem', { name: '打开节点文档' }).click()
  await expect(
    dialog.getByRole('button', { name: '新建与展开', exact: true }),
  ).toBeVisible()
  await dialog
    .getByRole('button', { name: '打开节点文档 · 新建与展开' })
    .click()
  await expect(
    dialog.getByRole('heading', { name: '新建与展开' }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: '添加子主题' }).click()
  await dialog.getByRole('textbox', { name: '文档主题标题' }).fill('来自文档')
  await dialog.getByRole('heading').click()
  await dialog.getByRole('button', { name: '思维导图', exact: true }).click()
  await expect(node('来自文档')).toBeVisible()
  const result = await page.evaluate(
    async (id) =>
      (window as any).thinkshaper.workspace().read({
        path: '体验设计.md',
        scope: 'markdown',
        topic: id,
      }),
    child,
  )
  expect(result.content).toBe('# 新建与展开\n- 来自文档')
})

test('给附件写 Markdown 并保留原件，历史版本和冲突均可读', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await page
    .locator('input[type=file][multiple]')
    .first()
    .setInputFiles({
      name: '录音.wav',
      mimeType: 'audio/wav',
      buffer: Buffer.from('RIFF----WAVE'),
    })
  await expect(
    page.locator('[data-file-card]').filter({ hasText: '录音' }).first(),
  ).toBeVisible()
  const result = await page.evaluate(async () => {
    const fs = (window as any).thinkshaper.workspace()
    const path = '录音.wav'
    const original = await fs.read({ path, scope: 'source' })
    const write = (content: string, expect: string) =>
      fs.write({ path, format: 'markdown', content, expect })
    await write('## 会议记录', original.etag)
    const first = await fs.read({ path, scope: 'markdown' })
    await write('## 讨论结论', first.etag)
    let conflict = false
    try {
      await write('过期', first.etag)
    } catch {
      conflict = true
    }
    const before = await fs.read({
      path,
      version: +first.etag.split('@')[1],
      scope: 'markdown',
    })
    const current = await fs.read({ path, scope: 'markdown' })
    return {
      conflict,
      before: before.content,
      current: current.content,
      original: original.content,
      after: (await fs.read({ path, scope: 'source' })).content,
    }
  })
  expect(result.before).toBe('## 会议记录')
  expect(result.current).toBe('## 讨论结论')
  expect(result.conflict).toBe(true)
  expect(result.after).toBe(result.original)
})

test('拖动附件移动卡片，点击附件可打开原件与 Markdown 文档', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await page
    .locator('input[type=file][multiple]')
    .first()
    .setInputFiles({
      name: '随手记.md',
      mimeType: 'text/plain',
      buffer: Buffer.from('# 灵感\n\n一段正文。'),
    })
  const card = page.locator('[data-file-card]').filter({ hasText: '灵感' })
  const before = (await card.boundingBox())!
  const x = before.x + before.width / 2,
    y = before.y + before.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 90, y - 42, { steps: 12 })
  await page.mouse.up()
  await expect
    .poll(async () => (await card.boundingBox())!.x - before.x)
    .toBeCloseTo(90, 0)
  await card.click()
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: '灵感' }),
  ).toBeVisible()
})

test('外部修改分支后文档保留本机草稿，重新打开能读到新版', async ({ page }) => {
  await page.goto('/')
  const face = page.getByRole('treeitem', { name: '交互节奏', exact: true })
  await face.locator('.mind-map-face').click()
  const topic = await face.getAttribute('data-topic')
  const doc = page.getByRole('dialog', { name: '文档视图' })
  await page.getByRole('button', { name: '文档视图', exact: true }).click()
  await doc.getByRole('button', { name: 'Markdown', exact: true }).click()
  const raw = doc.getByLabel('Markdown 源文')
  await raw.fill('# 我的草稿')
  const description = await page.evaluate(async (topic) => {
    const fs = (window as any).thinkshaper.workspace('另一个编辑者'),
      path = '体验设计.md'
    const meta = await fs.read({ path, topic, scope: 'metadata' })
    await fs.write({
      path,
      topic,
      format: 'markdown',
      expect: meta.etag,
      content: '# 交互节奏\n> 从外部更新。\n- 创建与展开\n- 拖动与吸附',
    })
    return meta.name
  }, topic)
  expect(description).toBe('交互节奏')
  await doc.getByRole('button', { name: '完成编辑' }).click()
  await expect(doc.getByRole('alert')).toContainText('文件已变化')
  await expect(raw).toHaveValue('# 我的草稿')
  await page.reload()
  await face.locator('.mind-map-face').click()
  await page.getByRole('button', { name: '文档视图', exact: true }).click()
  await expect(raw).toHaveValue('# 我的草稿')
  await doc.getByRole('button', { name: '完成编辑' }).click()
  await doc.getByRole('button', { name: '放弃草稿，查看最新内容' }).click()
  await expect(doc.getByText('从外部更新。')).toBeVisible()
})

test('独立 Markdown 文件卡从画布原位放大，编辑返回后封面同步', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const tool = page.getByRole('button', { name: '新建文档', exact: true })
  const button = (await tool.boundingBox())!
  await page.mouse.move(button.x + button.width/2, button.y + button.height/2)
  await page.mouse.down()
  await page.mouse.move(805, 320, {steps:7})
  await page.mouse.up()
  const card = page.locator('[data-file-card]').filter({hasText:'未命名文档'})
  const bounds = (await card.boundingBox())!
  expect(bounds.x + bounds.width / 2).toBeCloseTo(805, 0)
  await card.click()
  const dialog = page.getByRole('dialog', { name:'文档视图' })
  await expect(dialog).toHaveAttribute('data-spatial-phase','entering')
  await expect(dialog).toHaveAttribute('data-spatial-phase','open')
  await dialog.getByRole('button', {name:'Markdown', exact:true}).click()
  await dialog.getByRole('textbox', {name:'Markdown 源文'}).fill('# 设计记录\n\n第二段正文。')
  await dialog.getByRole('button', {name:'完成编辑'}).click()
  await expect(dialog.getByRole('heading')).toHaveText('设计记录')
  await dialog.getByRole('button', {name:'返回画布'}).click()
  await expect(dialog).toHaveAttribute('data-spatial-phase','leaving')
  await expect(dialog).toHaveCount(0)
  const renamed = page.locator('[data-file-card]').filter({hasText:'设计记录'})
  expect(await renamed.boundingBox()).toEqual(bounds)
  await page.reload()
  await renamed.click()
  await expect(dialog.getByText('第二段正文。')).toBeVisible()
})

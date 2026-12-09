import { test, expect } from '@playwright/test'

// The production HTTP service supplies the skill catalog; only model inference is replaced.
test('侧栏技能用于同一个画布会话，发送前可撤掉', async ({ page }) => {
  await page.route('**/api/agent/models', (route) =>
    route.fulfill({
      json: { models: [{ id: 'test', name: '测试' }], defaultModel: 'test' },
    }),
  )
  const packets: { skill?: string; conversationId: string }[] = []
  await page.routeWebSocket('**/api/agent/chat', (ws) =>
    ws.onMessage((raw) => {
      packets.push(JSON.parse(String(raw)))
      ws.send(JSON.stringify({ type: 'done', text: '已整理' }))
    }),
  )
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const open = page.getByRole('button', { name: '技能', exact: true })
  await open.click()
  const lib = page.getByRole('main', { name: '技能库' })
  await lib.getByRole('textbox', { name: '搜索技能' }).fill('多模态')
  await lib.getByRole('button', { name: /多模态资料整理/ }).click()
  await expect(lib.getByText(/canvas_extract/).first()).toBeVisible()
  await lib.getByRole('button', { name: '在对话中使用' }).click()
  const input = page.getByLabel('画布对话输入')
  await expect(input).toBeFocused()
  await input.fill('整理访谈')
  await input.press('Enter')
  await expect(page.locator('.message.assistant')).toContainText('已整理')
  expect(packets[0].skill).toBe('anything2knowledge')
  await input.fill('继续')
  await input.press('Enter')
  await expect.poll(() => packets.length).toBe(2)
  expect(packets[1].conversationId).toBe(packets[0].conversationId)
  expect(packets[1].skill).toBeUndefined()
})

test('专业技能可在侧栏读取随包参考文档并回到技能入口', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('button', { name: '技能', exact: true }).click()
  const lib = page.getByRole('main', { name: '技能库' })
  await expect(
    lib.locator('.skill-group').first().locator('.skill-row'),
  ).toHaveCount(14)
  await lib.getByRole('button', { name: /销售商务/ }).click()
  await lib.getByTitle('浏览技能文件').click()
  await lib.getByRole('button', { name: 'references/', exact: true }).click()
  await lib
    .getByRole('button', { name: '06-CRM记录与销售预测.md', exact: true })
    .click()
  await expect(lib.locator('.chat-markdown')).toContainText('CRM')
  await lib.getByRole('button', { name: '返回上一级' }).click()
  await expect(
    lib.getByRole('button', { name: '06-CRM记录与销售预测.md', exact: true }),
  ).toBeVisible()
})

test('识别结果可以预览、生成导图并在原件上回读', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await page.route('**/api/knowledge/extract?**', async (route) => {
    expect(route.request().method()).toBe('POST')
    expect(route.request().headers()['content-type']).toBe(
      'application/octet-stream',
    )
    return route.fulfill({ json: { text: '访谈安排\n周一上午' } })
  })
  await page.getByRole('button', { name: '整理资料', exact: true }).click()
  const intake = page.getByRole('dialog', { name: '整理资料' })
  await intake.getByRole('button', { name: /上传图片/ }).click()
  await intake.locator('input[type=file]').setInputFiles({
    name: '访谈白板.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3ioAAAAASUVORK5CYII=',
      'base64',
    ),
  })
  await intake.getByRole('button', { name: '识别图片文字' }).click()
  await expect(intake.locator('textarea')).toHaveValue(/周一上午/)
  await intake.getByRole('button', { name: '预览大纲' }).click()
  await intake.getByRole('button', { name: '生成大纲和导图' }).click()
  await expect(page.getByRole('tree', { name: '访谈白板' })).toBeVisible()
  const text = await page.evaluate(
    async () =>
      (
        await (window as any).thinkshaper
          .workspace()
          .read({ path: '访谈白板.png' })
      ).content,
  )
  expect(text).toContain('周一上午')
})

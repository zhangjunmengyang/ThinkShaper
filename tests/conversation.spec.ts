import { test, expect } from '@playwright/test'

test('窄面板可搜索和切换模型，流式和历史消息使用相同 Markdown 排版', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  const models = [
    { id: 'first', name: '默认模型' },
    { id: 'second', name: '一个用于检查窄面板宽度的长模型名称' },
  ]
  await page.route('**/api/pi/models', (route) =>
    route.fulfill({ json: { models, defaultModel: 'first' } }),
  )
  const markdown = [
    '## 结论', '', '- **入口**容易被忽略', '- 增加原文链接', '',
    '| 来源 | 人数 |', '| --- | --- |', '| 访谈 | 2 |', '',
    '```js', 'const result = true', '```', '', '[外部链接](https://example.org)',
  ].join('\n')
  let sentModel = ''
  let finish!: () => void
  await page.routeWebSocket('**/api/pi/chat', (ws) => {
    ws.onMessage((raw) => {
      sentModel = JSON.parse(String(raw)).modelId
      ws.send(JSON.stringify({ type: 'started', model: models[1].name }))
      ws.send(JSON.stringify({ type: 'delta', text: markdown }))
      finish = () => ws.send(JSON.stringify({ type: 'done', model: models[1].name, text: markdown }))
    })
  })
  await page.goto('/')
  const openChat = page.getByRole('button', { name: '画布对话', exact: true })
  await openChat.click()
  await expect(page.getByTitle('切换对话或便签')).toHaveCount(0)
  await page.getByRole('button', { name: '整理一份资料' }).click()
  await expect(page.getByLabel('画布对话输入')).toHaveValue('请把这份资料整理成一张思维导图。')
  await page.getByTitle('引用画布文件').click()
  const picker = page.getByRole('button', { name: /选择对话模型/ })
  await picker.click()
  const search = page.getByRole('combobox', { name: '搜索模型' })
  await expect(search).toBeFocused()
  await search.fill('不存在')
  await expect(page.getByText('没有匹配的模型')).toBeVisible()
  await search.press('Escape')
  await expect(picker).toBeFocused()
  await picker.press('ArrowDown')
  await search.fill('长模型')
  const option = page.getByRole('option', { name: models[1].name })
  await expect(option).toBeVisible()
  const popover = await page.locator('.model-popover').boundingBox()
  const panel = await page.getByRole('complementary', { name: '画布对话' }).boundingBox()
  expect(popover!.x + popover!.width).toBeLessThanOrEqual(panel!.x + panel!.width)
  await search.press('Enter')
  await expect(picker).toHaveAccessibleName('选择对话模型，当前为' + models[1].name)
  await page.getByLabel('画布对话输入').fill('请把 **访谈** 记成一张便签。')
  await page.getByRole('button', { name: '发送', exact: true }).click()
  const live = page.locator('.messages [role=status]')
  await expect(live.getByRole('heading', { name: '结论' })).toBeVisible()
  await expect(live.getByRole('cell', { name: '访谈' })).toBeVisible()
  await expect(picker).toBeDisabled()
  expect(sentModel).toBe('second')
  finish()
  await expect(page.locator('.message.assistant pre code')).toHaveText('const result = true\n')
  await expect(page.locator('.message.user strong')).toHaveText('访谈')
  await expect(picker).toBeEnabled()
  await page.reload()
  await openChat.click()
  await expect(page.getByRole('heading', { name: '结论' })).toBeVisible()
  await expect(page.getByRole('link', { name: '外部链接' })).toHaveAttribute('href', 'https://example.org')
  await expect(picker).toHaveAccessibleName('选择对话模型，当前为' + models[1].name)
})

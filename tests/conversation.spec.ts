import { test, expect } from '@playwright/test'

test('窄面板可搜索和切换模型，流式和历史消息使用相同 Markdown 排版', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  const models = [
    { id: 'first', name: '默认模型' },
    { id: 'second', name: '一个用于检查窄面板宽度的长模型名称' },
  ]
  await page.route('**/api/agent/models', (route) =>
    route.fulfill({ json: { models, defaultModel: 'first' } }),
  )
  const markdown = [
    '## 结论', '', '- **入口**容易被忽略', '- 增加原文链接', '',
    '| 来源 | 人数 |', '| --- | --- |', '| 访谈 | 2 |', '',
    '```js', 'const result = true', '```', '', '[外部链接](https://example.org)',
  ].join('\n')
  let sentModel = ''
  let finish!: () => void
  await page.routeWebSocket('**/api/agent/chat', (ws) => {
    ws.onMessage((raw) => {
      sentModel = JSON.parse(String(raw)).modelId
      ws.send(JSON.stringify({ type: 'started', model: models[1].name }))
      ws.send(JSON.stringify({ type: 'delta', text: markdown }))
      finish = () => ws.send(JSON.stringify({ type: 'done', model: models[1].name, text: markdown }))
    })
  })
  await page.goto('/#canvas')
  const openChat = page.getByRole('button', { name: '画布对话', exact: true })
  await openChat.click()
  await expect(page.getByTitle('切换对话或便签')).toHaveCount(0)
  await page.getByRole('button', { name: '整理一份资料' }).click()
  await expect(page.getByLabel('画布对话输入')).toHaveValue('请把这份资料整理成一张思维导图。')
  await page.getByTitle('引用画布文件').click()
  const picker = page.getByRole('combobox', { name: /选择对话模型/ })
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

test('旧会话、新会话和后台回复各自保留上下文，切换和刷新恢复草稿', async ({ page }) => {
  await page.route('**/api/agent/models', (route) => route.fulfill({
    json: { models: [{ id: 'test', name: '测试模型' }], defaultModel: 'test' },
  }))
  type Prompt = { text: string; conversationId: string; history: { role: string; text: string }[] }
  const prompts: Prompt[] = []
  let finishOld!: () => void
  await page.routeWebSocket('**/api/agent/chat', (ws) => {
    ws.onMessage((raw) => {
      const prompt: Prompt = JSON.parse(String(raw))
      prompts.push(prompt)
      ws.send(JSON.stringify({ type: 'started', model: '测试模型' }))
      const finish = () => ws.send(JSON.stringify({ type: 'done', text: '答复：' + prompt.text }))
      if (prompt.text === '延续旧话题') finishOld = finish
      else finish()
    })
  })
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const pageId = 'page:page'
  const snapshot = { excalidraw: { version: 1, pageId, pages: [{ id: pageId, name: '画布' }],
    scenes: { [pageId]: { elements: [], groups: [] } }, files: {} } }
  const legacy = [{ role: 'user', text: '旧版调研' }, { role: 'assistant', text: '已有结论' }]
  const importBoard = (name: string, messages: typeof legacy) => page.locator('input[accept=".thinkshaper,.json"]').setInputFiles({
    name: name + '.thinkshaper', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ snapshot, messages })),
  })
  const chat = page.getByRole('complementary', { name: '画布对话' })
  const input = chat.getByRole('textbox', { name: '画布对话输入' })
  const history = page.getByRole('dialog', { name: '历史会话' })
  const send = async (text: string) => {
    await input.fill(text)
    await input.press('Enter')
  }
  async function select(title: string) {
    await chat.getByRole('button', { name: '历史会话' }).click()
    await history.getByRole('button', { name: new RegExp(title) }).click()
    await expect(input).toBeFocused()
  }

  await importBoard('旧版画布', legacy)
  await expect(chat.locator('.message.assistant')).toContainText('已有结论')
  await send('延续旧话题')
  await expect.poll(() => prompts.length).toBe(1)
  expect(prompts[0].history).toEqual(legacy)
  await input.fill('旧会话草稿')
  await chat.getByRole('button', { name: '新建会话' }).click()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('')
  await expect(chat.locator('.message')).toHaveCount(0)
  await send('新话题')
  await expect(chat.locator('.message.assistant')).toContainText('答复：新话题')
  expect(prompts[1].history).toEqual([])
  expect(prompts[1].conversationId).not.toBe(prompts[0].conversationId)
  finishOld()
  await input.fill('新会话草稿')
  await select('旧版调研')
  await expect(chat.locator('.message.assistant').last()).toContainText('答复：延续旧话题')
  await expect(input).toHaveValue('旧会话草稿')
  await page.reload()
  await expect(input).toHaveValue('旧会话草稿')
  await expect(chat.locator('.messages')).not.toContainText('新话题')
  await send('接上次继续')
  await expect(chat.locator('.message.assistant').last()).toContainText('答复：接上次继续')
  expect(prompts[2].conversationId).toBe(prompts[0].conversationId)
  expect(prompts[2].history.map((m) => m.text)).toEqual(['旧版调研', '已有结论', '延续旧话题', '答复：延续旧话题'])
  await select('新话题')
  await expect(input).toHaveValue('新会话草稿')
  await expect(chat.locator('.message')).toHaveCount(2)
  await chat.getByRole('button', { name: '新建会话' }).click()
  await page.reload()
  await expect(chat.locator('.message')).toHaveCount(0)
  await chat.getByRole('button', { name: '历史会话' }).click()
  await expect(history.getByRole('button')).toHaveCount(3)
  await expect(history.locator('[aria-current=true]')).toContainText('新会话')
  await page.keyboard.press('Escape')
  await expect(history).toHaveCount(0)
  await importBoard('另一张画布', [])
  await expect(page.getByRole('button',{name:'画布页菜单'})).toContainText('另一张画布')
  await chat.getByRole('button', { name: '历史会话' }).click()
  await expect(history.getByRole('button')).toHaveCount(0)
  await expect(history.getByText(/发出第一条消息后/)).toBeVisible()
})

test('画布引用随消息发送，工具状态与终端输出在同一条回复中更新', async ({ page }) => {
  await page.route('**/api/agent/models', (route) =>
    route.fulfill({ json: { models: [{ id: 'demo', name: '测试模型' }], defaultModel: 'demo' } }),
  )
  let prompt: { reference?: string; text: string } | undefined
  let finish!: () => void
  await page.routeWebSocket('**/api/agent/chat', (ws) => {
    ws.onMessage((raw) => {
      prompt = JSON.parse(String(raw))
      const step = { id: 'op1', name: 'bash', state: 'running', target: 'ls -l' }
      ws.send(JSON.stringify({ type: 'started', model: '测试模型' }))
      ws.send(JSON.stringify({ type: 'step', step }))
      finish = () => {
        ws.send(
          JSON.stringify({
            type: 'step',
            step: { ...step, state: 'completed', detail: 'notes.md\noutline.md', duration: 200 },
          }),
        )
        ws.send(JSON.stringify({ type: 'done', text: '整理完成。' }))
      }
    })
  })
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const panel = page.getByRole('complementary', { name: '画布对话' })
  await panel.getByRole('button', { name: '整理一份资料' }).click()
  await page.getByRole('option', { name: /体验设计.md/ }).click()
  await expect(panel.getByTitle('取消引用')).toBeVisible()
  const input = panel.getByLabel('画布对话输入')
  await input.press('Shift+Enter')
  expect(prompt).toBeUndefined()
  await input.press('Enter')
  await expect(panel.getByRole('button', { name: /正在执行.*1 步/ })).toHaveAttribute(
    'aria-expanded',
    'true',
  )
  expect(prompt?.reference).toBeTruthy()
  expect(prompt?.text).toBe('请把这份资料整理成一张思维导图。')
  await expect(panel.getByTitle('取消引用')).toHaveCount(0)
  finish()
  const group = panel.getByRole('button', { name: /执行记录.*1 步/ })
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  await group.click()
  await panel.getByRole('button', { name: /运行命令.*ls/ }).click()
  const terminal = panel.locator('[data-slot=terminal-block]')
  await expect(terminal).toContainText('outline.md')
  await expect(terminal.getByRole('button', { name: '复制输出' })).toBeVisible()
  await expect(panel.locator('.aui-assistant-action-bar-root')).toBeVisible()
  await expect(panel.locator('[data-slot=aui_message-group] details, .agent-log summary')).toHaveCount(0)
})

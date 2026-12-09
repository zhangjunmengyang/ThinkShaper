import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Only the model endpoint is simulated. Exercise the shipped OpenCode binary, MCP,
// the production WebSocket bridge and the browser's real board store together.
test('OpenCode 执行、审批、回传视频、恢复上下文和停止', async ({ page }, testInfo) => {
  test.setTimeout(90000)
  const dir = await mkdtemp(join(tmpdir(), 'thinkshaper-chat-'))
  let restored = false
  let answerReceived = false
  let sawTools: string[] = []
  const actions = [
    ['ts_canvas_list', {}],
    ['ts_canvas_write', { path: '场景设计.md', content: '准备四个镜头' }],
    [
      'bash',
      {
        command: 'cp "' + resolve('tests/fixtures/canvas-clip.mp4') + '" demo.mp4',
        description: '复制测试视频',
      },
    ],
    ['ts_canvas_attach', { path: 'demo.mp4' }],
  ] as const
  const gateway = createServer(async (req, res) => {
    let body = ''
    for await (const bytes of req) body += bytes
    const prompt = JSON.parse(body)
    sawTools = prompt.tools.map((t: any) => t.function.name)
    const msgs = prompt.messages
    const lastUser = msgs.findLastIndex((m: any) => m.role === 'user')
    const calls = msgs.slice(lastUser).filter((m: any) => m.role === 'tool').length
    const input = JSON.stringify(msgs[lastUser].content)
    const resume = input.includes('继续验收')
    if (resume) restored = msgs.slice(0, lastUser).some((m: any) => m.role === 'tool')
    const ask = input.includes('选择画幅')
    if (ask && calls) answerReceived = JSON.stringify(msgs.at(-1)).includes('竖屏')
    const action = ask
      ? calls
        ? undefined
        : ([
            'question',
            {
              questions: [
                {
                  header: '画幅',
                  question: '要用哪种画幅？',
                  options: [
                    { label: '横屏', description: '16:9' },
                    { label: '竖屏', description: '9:16' },
                  ],
                },
              ],
            },
          ] as const)
      : resume
        ? undefined
        : input.includes('取消验收')
          ? actions[2]
          : actions[calls]
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const send = (delta: object, finish_reason: string | null = null) =>
      res.write(
        'data: ' +
          JSON.stringify({
            id: 'synthetic',
            model: 'test',
            object: 'chat.completion.chunk',
            created: 1,
            choices: [{ index: 0, delta, finish_reason }],
          }) +
          '\n\n',
      )
    send({ role: 'assistant' })
    if (action)
      send({
        tool_calls: [
          {
            index: 0,
            id: 'call_' + lastUser + '_' + calls,
            type: 'function',
            function: { name: action[0], arguments: JSON.stringify(action[1]) },
          },
        ],
      })
    else send({ content: ask ? '已确认画幅' : resume ? '恢复成功' : '已将视频放入画布。' })
    send({}, action ? 'tool_calls' : 'stop')
    res.end('data: [DONE]\n\n')
  })
  gateway.listen(0, '127.0.0.1')
  await once(gateway, 'listening')
  const address = gateway.address() as { port: number }
  await writeFile(
    join(dir, 'models.json'),
    JSON.stringify({
      providers: {
        local: {
          baseUrl: 'http://127.0.0.1:' + address.port,
          api: 'openai-completions',
          apiKey: 'test-key',
          models: [{ id: 'test', name: '测试网关' }],
        },
      },
    }),
  )
  const resources = process.env.THINKSHAPER_TEST_APP
    ? resolve(process.env.THINKSHAPER_TEST_APP, 'Contents/Resources')
    : undefined
  const server = spawn(
    resources ? join(resources, 'node') : process.execPath,
    ['mac/server.mjs', '--port', '0'],
    {
      cwd: resources,
      env: { ...process.env, THINKSHAPER_CONFIG_DIR: dir, THINKSHAPER_COLLECTION_DIR: dir },
      stdio: ['pipe', 'pipe', 'inherit'],
    },
  )
  try {
    const [data] = await once(server.stdout, 'data')
    await page.goto('http://127.0.0.1:' + String(data).trim().split(' ')[1] + '/#canvas')
    const chat = page.getByRole('button', { name: '画布对话', exact: true })
    const panel = page.getByRole('complementary', { name: '画布对话' })
    const input = panel.getByLabel('画布对话输入')
    const send = async (text: string) => {
      await expect(panel.getByRole('combobox', { name: /选择对话模型/ })).toBeEnabled()
      await input.fill(text)
      await input.press('Enter')
    }
    await page.getByRole('tree', { name: '体验设计' }).waitFor()
    if (!(await panel.isVisible())) await chat.click()
    await expect(panel.getByLabel('执行引擎')).toHaveCount(0)
    await send('添加演示片段')
    const allow = panel.getByRole('button', { name: '允许这一次' })
    await expect(allow).toBeVisible({ timeout: 30000 })
    expect(sawTools).toEqual(
      expect.arrayContaining([
        'ts_skill_read',
        'webfetch',
        'websearch',
        'bash',
        'ts_canvas_extract',
        'ts_canvas_attach',
      ]),
    )
    await expect(panel.locator('.agent-log')).toContainText('写入画布')
    if (await panel.getByText('允许访问工作目录外的文件？').isVisible()) await allow.click()
    await expect(panel.getByText('允许运行命令？')).toBeVisible()
    await panel.screenshot({ path: testInfo.outputPath('approval.png') })
    await allow.click()
    await expect(panel.getByText('已将视频放入画布。')).toBeVisible({ timeout: 20000 })
    await panel.screenshot({ path: testInfo.outputPath('collapsed.png'), animations: 'disabled' })
    await panel.getByRole('button', { name: /执行记录.*4 步/ }).click()
    await expect(panel.locator('.agent-log [data-step-state=completed]')).toHaveCount(4)
    const commandRow = panel.getByRole('button', { name: /运行命令.*cp/ })
    await expect(commandRow).toHaveAttribute('aria-expanded', 'false')
    await expect(panel.locator('.agent-log summary')).toHaveCount(0)
    await panel.screenshot({ path: testInfo.outputPath('activity.png'), animations: 'disabled' })
    await commandRow.focus()
    await page.keyboard.press('Enter')
    await expect(commandRow).toHaveAttribute('aria-expanded', 'true')
    await expect(panel.locator('[data-slot=terminal-block]')).toContainText('demo.mp4')
    await expect(panel.locator('[data-slot=terminal-block]')).not.toContainText('(no output)')
    await panel.screenshot({ path: testInfo.outputPath('expanded.png'), animations: 'disabled' })
    await commandRow.click()
    await expect(commandRow).toHaveAttribute('aria-expanded', 'false')
    const meta = (path: string) =>
      page.evaluate(
        async (path) => (window as any).thinkshaper.workspace().read({ path, scope: 'metadata' }),
        path,
      )
    expect((await meta('demo.mp4')).kind).toBe('video')
    expect((await meta('场景设计.md')).kind).toBe('note')
    await page.reload()
    await page.getByRole('tree', { name: '体验设计' }).waitFor()
    if (!(await panel.isVisible())) await chat.click()
    await expect(panel.getByRole('button', { name: /执行记录.*4 步/ })).toBeVisible()
    await send('继续验收')
    await expect(panel.getByText('恢复成功')).toBeVisible({ timeout: 25000 })
    expect(restored).toBeTruthy()
    await send('选择画幅')
    await panel.getByLabel('竖屏').check({ timeout: 15000 })
    await panel.getByRole('button', { name: '继续', exact: true }).click()
    await expect(panel.getByText('已确认画幅')).toBeVisible()
    expect(answerReceived).toBeTruthy()
    await send('取消验收')
    await expect(allow).toBeVisible({ timeout: 10000 })
    await panel.getByRole('button', { name: '停止回复' }).click()
    await expect(allow).toHaveCount(0)
    await expect(panel.getByRole('alert')).toHaveText('已停止。')
    await expect(panel.getByRole('combobox', { name: /选择对话模型/ })).toBeEnabled()
  } finally {
    await page.close()
    gateway.close()
    server.kill()
    await once(server, 'exit')
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  }
})

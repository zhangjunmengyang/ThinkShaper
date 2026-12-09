import { test, expect } from '@playwright/test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canvasTools, knowledgeTools } from '../server/agent/canvas-tools.mjs'
import { historyForPrompt } from '../integrations/opencode/session.mjs'
import { skillLibrary } from '../server/skills.mjs'

test('画布工具按需读取目录，再从指定资料生成可追溯的画布对象', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const sourcePath = '访谈原文.md'
  await page.evaluate(async (path) => {
    const ws = window.thinkshaper.workspace('采访者')
    await ws.create({
      kind: 'note',
      name: path,
      description: '关于首次上手的访谈',
      content: '使用者第一次打开时找不到导出。',
    })
  }, sourcePath)
  const client = await page.evaluateHandle(() => window.thinkshaper.workspace('OpenCode'))
  const calls = []
  const workspace = Object.fromEntries(
    ['list', 'read', 'write', 'edit', 'move', 'delete'].map((method) => [
      method,
      async (args) => {
        calls.push(method)
        return client.evaluate((ws, { method, args }) => ws[method](args), {
          method,
          args,
        })
      },
    ]),
  )
  const dir = await mkdtemp(join(tmpdir(), 'thinkshaper-tools-'))
  const pathToSkill = join(dir, 'SKILL.md')
  await writeFile(pathToSkill, '---\nname: sample\ndescription: 访谈示例\n---\n先核对访谈对象')
  const library = skillLibrary(dir, async () => [
    { name: 'interviews:sample', description: '访谈示例', path: pathToSkill },
  ])
  try {
    const tools = new Map(
      [...canvasTools(workspace), ...knowledgeTools(workspace, library)].map((tool) => [
        tool.name,
        tool,
      ]),
    )
    expect([...tools.keys()].sort()).toEqual(
      [
        ...Object.keys(workspace).map((n) => 'canvas_' + n),
        'canvas_extract',
        'skill_list',
        'skill_read',
      ].sort(),
    )
    const directory = (await tools.get('canvas_list').execute('qa', {})).content[0].text
    expect(calls).toEqual(['list'])
    expect(Buffer.byteLength(directory)).toBeLessThanOrEqual(1400)
    expect(directory).toContain('访谈原文')
    expect(directory).not.toContain('找不到导出')
    expect((await tools.get('skill_list').execute('qa', { match: '多模态' })).content[0].text).toContain(
      'anything2knowledge',
    )
    expect(
      (await tools.get('skill_read').execute('qa', { name: 'anything2knowledge' })).content[0].text,
    ).toContain('canvas_extract')
    const discover = async (args) => (await tools.get('skill_list').execute('qa', args)).content[0].text
    expect(await discover({ match: '销售商务' })).toContain('sales-proposals')
    expect(await discover({ match: 'Codex' })).toContain('interviews:sample')
    expect(
      (await tools.get('skill_read').execute('qa', { name: 'interviews:sample' })).content[0].text,
    ).toBe('先核对访谈对象')
    expect(await discover({})).toContain('offset=12')
    expect(await discover({ offset: 12 })).toContain('anything2knowledge')
    const sales = async (file) =>
      (await tools.get('skill_read').execute('qa', { name: 'sales-proposals', file })).content[0].text
    expect(await sales('./')).toContain('references/')
    expect(await sales('./references/')).toContain('06-CRM记录与销售预测.md')
    expect(await sales('references/06-CRM记录与销售预测.md')).toContain('CRM')
    const invokeText = async (name, args) =>
      (await tools.get('canvas_' + name).execute('qa', args, new AbortController().signal)).content[0]
        .text
    const invoke = async (name, args) => JSON.parse(await invokeText(name, args))
    expect(await invokeText('read', { path: sourcePath })).toContain('第一次打开时找不到导出')
    const path = '笔记/下一轮.md'
    const note = await invoke('write', { path, content: '初稿' })
    expect(note.kind).toBe('note')
    const longLine = '中文😀'.repeat(280)
    const body = '# 首行\r\n\r\n> 摘要\r\n\r\n' + longLine + '\n尾行'
    await invoke('write', { path, content: body })
    expect(await invokeText('read', { path, offset: 6, limit: 1 })).toBe('尾行')
    let restored = ''
    let range = { path }
    for (;;) {
      const reply = await invokeText('read', range)
      expect(Buffer.byteLength(reply)).toBeLessThanOrEqual(1400)
      const next = reply.match(/\n\n\[续读 offset=(\d+)(?: column=(\d+))? expect="([^"]+)"\]$/)
      if (!next) {
        restored += reply
        break
      }
      restored += reply.slice(0, next.index)
      range = { path, offset: Number(next[1]), column: Number(next[2] || 0), expect: next[3] }
    }
    expect(restored).toBe(body)
    await expect(
      invoke('edit', {
        path,
        edits: [
          { oldText: '尾行', newText: '尾声' },
          { oldText: '不存在', newText: '新增' },
        ],
      }),
    ).rejects.toThrow('未找到')
    expect(await invokeText('read', { path, offset: 6 })).toBe('尾行')
    const metadata = await invoke('read', { path: sourcePath, scope: 'metadata' })
    expect(metadata.content).toBeUndefined()
    expect(metadata.description).toBe('关于首次上手的访谈')
    const original = await invoke('read', {
      path: metadata.ref,
      scope: 'content',
      expect: metadata.etag,
    })
    expect(original.content).toContain('找不到导出')
    const args = {
      kind: 'map',
      path: '访谈整理/上手问题.md',
      description: '首次上手时的障碍与改进',
      source: metadata.ref,
      sourceExpect: original.etag,
      content: '# 上手问题\n- 导出入口\n  - 放进右侧工具栏',
    }
    const map = await invoke('write', args)
    const info = await invoke('read', { path: map.ref, scope: 'metadata' })
    expect(info).toMatchObject({
      name: '上手问题.md',
      path: '访谈整理/上手问题.md',
      kind: 'map',
      source: metadata.ref,
      sourceName: sourcePath,
      sourceRevision: metadata.revision,
      by: 'OpenCode',
      description: args.description,
    })
    await expect(page.getByRole('tree', { name: '上手问题' })).toHaveCount(1)
    const branches = await invoke('read', { path: map.ref, scope: 'outline' })
    expect(branches.items.map((item) => item.title)).toEqual(['导出入口'])
    await expect(invoke('write', { ...args, kind: 'note' })).rejects.toThrow('类型不同')
    await expect(invoke('write', { ...args, path: '错误来源.md', source: '无此文件' })).rejects.toThrow(
      '来源文件不存在',
    )
    await invoke('edit', {
      path: metadata.ref,
      edits: [
        { oldText: '找不到导出', newText: '已经找到导出' },
        { oldText: '使用者', newText: '参与者' },
      ],
      expect: original.etag,
    })
    await expect(invoke('write', { ...args, path: '陈旧引用.md' })).rejects.toThrow('重新读取')
    const cited = await invoke('read', {
      path: info.source,
      scope: 'content',
      version: info.sourceRevision,
    })
    expect(cited.content).toBe(original.content)
    await page.reload()
    await page.getByRole('tree', { name: '上手问题' }).waitFor()
    const after = await page.evaluate(
      (ref) => window.thinkshaper.workspace().read({ path: ref, scope: 'metadata' }),
      map.ref,
    )
    expect(after.source).toBe(metadata.ref)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('本机订阅入口仅在 Mac 显示，两个客户端通过 MCP 读写和断开画布', async ({ page, request }) => {
  const { spawn } = await import('node:child_process')
  const { randomUUID } = await import('node:crypto')
  const { createInterface } = await import('node:readline')
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const { StreamableHTTPClientTransport } =
    await import('@modelcontextprotocol/sdk/client/streamableHttp.js')
  await page.goto('/#canvas')
  await expect(page.getByTitle('在本机 Agent 中继续')).toHaveCount(0)
  expect((await request.get('/api/agent/local-agents')).status()).toBe(404)
  const key = randomUUID()
  const service = spawn(process.execPath, [new URL('../mac/server.mjs', import.meta.url).pathname], {
    env: {
      ...process.env,
      THINKSHAPER_DESKTOP_PORT: '0',
      THINKSHAPER_DESKTOP_SESSION: key,
    },
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  try {
    const lines = createInterface({ input: service.stdout })
    const line = await Promise.race([
      new Promise((resolve) => lines.once('line', resolve)),
      new Promise((_, reject) =>
        service.once('exit', (code) => reject(Error('本机服务已退出 ' + code))),
      ),
    ])
    const origin = 'http://127.0.0.1:' + line.split(' ')[1]
    await page.addInitScript((key) => (window.thinkshaperDesktopKey = key), key)
    await page.goto(origin + '/#canvas')
    await page.getByRole('tree', { name: '体验设计' }).waitFor()
    await page.getByRole('button', { name: '画布页菜单' }).click()
    await page.getByRole('button', { name: '连接外部终端' }).click()
    for (const name of ['Codex', 'Claude Code']) {
      await page.locator('.local-agent-row').filter({ hasText: name }).click()
      const field = page.getByLabel('本机启动命令')
      await expect(field).toBeVisible()
      const command = await field.inputValue()
      const endpoint = new URL(
        command.match(/http:\/\/127\.0\.0\.1:\d+\/api\/local-agent\/[a-f0-9-]+/)[0],
      )
      const client = new Client({ name: 'canvas-test', version: '1' })
      try {
        await client.connect(new StreamableHTTPClientTransport(endpoint))
        expect((await client.listTools()).tools).toHaveLength(6)
        const result = await client.callTool({
          name: 'canvas_list',
          arguments: {},
        })
        expect(Buffer.byteLength(result.content[0].text)).toBeLessThanOrEqual(1400)
        const created = await client.callTool({
          name: 'canvas_write',
          arguments: {
            kind: 'map',
            path: name + ' 的导图.md',
            description: '终端验收',
            content: '- 目录\n  - 正文',
          },
        })
        expect(created.isError).toBeFalsy()
        await expect(page.getByRole('tree', { name: name + ' 的导图' })).toHaveCount(1)
      } finally {
        await client.close()
      }
      await page.getByRole('button', { name: '断开', exact: true }).click()
      await expect.poll(async () => (await request.post(endpoint.href, { data: {} })).status()).toBe(404)
    }
  } finally {
    service.stdin.end()
    service.kill()
  }
})

test('旧画布的对话历史可带入新会话，恢复会话时不重复追加已处理的轮次', () => {
  const first = { role: 'user', text: '旧提问' }
  const saved = { role: 'assistant', text: '已存档', engine: 'OpenCode' }
  const recent = { role: 'user', text: '旧引擎的追问', engine: 'legacy' }
  const reply = { role: 'assistant', text: '补充材料' }
  const rows = [first, saved, recent, reply]
  expect(historyForPrompt(rows, true)).toEqual(rows.map(({ role, text }) => ({ role, text })))
  expect(historyForPrompt(rows, false)).toEqual([{ role: recent.role, text: recent.text }, reply])
  expect(historyForPrompt([first, saved], false)).toEqual([])
})

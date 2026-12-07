import { test, expect } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCanvasSession } from './index.mjs'

test('原生 Pi 会话先获得目录，再从指定资料生成可追溯的画布对象', async ({
  page,
}) => {
  await page.goto('/')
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
  const client = await page.evaluateHandle(() =>
    window.thinkshaper.workspace('Pi'),
  )
  const calls = []
  const workspace = Object.fromEntries(
    ['list', 'read', 'create', 'write', 'edit', 'move', 'delete'].map(
      (method) => [
        method,
        async (args) => {
          calls.push(method)
          return client.evaluate((ws, { method, args }) => ws[method](args), {
            method,
            args,
          })
        },
      ],
    ),
  )
  const dir = await mkdtemp(join(tmpdir(), 'thinkshaper-pi-'))
  const { session } = await createCanvasSession(workspace, {
    cwd: dir,
    agentDir: dir,
  })
  try {
    expect(calls).toEqual(['list'])
    const directory = session.messages.at(-1)
    expect(directory.customType).toBe('thinkshaper-directory')
    expect(Buffer.byteLength(directory.content)).toBeLessThanOrEqual(1400)
    expect(directory.content).not.toContain('找不到导出')
    expect(session.systemPrompt).toContain('canvas_read')
    expect(session.getActiveToolNames().sort()).toEqual(
      Object.keys(workspace)
        .map((n) => 'canvas_' + n)
        .sort(),
    )
    const tools = new Map(
      session.agent.state.tools.map((tool) => [tool.name, tool]),
    )
    const invoke = async (name, args) =>
      JSON.parse(
        (
          await tools
            .get('canvas_' + name)
            .execute('qa', args, new AbortController().signal)
        ).content[0].text,
      )
    const metadata = await invoke('read', { path: sourcePath })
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
      name: '上手问题',
      folder: '访谈整理',
      description: '首次上手时的障碍与改进',
      source: metadata.ref,
      sourceExpect: original.etag,
      content: '# 上手问题\n- 导出入口\n  - 放进右侧工具栏',
    }
    const map = await invoke('create', args)
    const info = await invoke('read', { path: map.ref })
    expect(info).toMatchObject({
      name: '上手问题.md',
      path: '访谈整理/上手问题.md',
      kind: 'map',
      source: metadata.ref,
      sourceName: sourcePath,
      sourceRevision: metadata.revision,
      by: 'Pi',
      description: args.description,
    })
    await expect(page.getByRole('tree', { name: '上手问题' })).toHaveCount(1)
    const branches = await invoke('read', { path: map.ref, scope: 'outline' })
    expect(branches.items.map((item) => item.title)).toEqual(['导出入口'])
    await expect(invoke('create', args)).rejects.toThrow('同名')
    await expect(
      invoke('create', { ...args, name: '错误来源', source: '无此文件' }),
    ).rejects.toThrow('来源文件不存在')
    await invoke('edit', {
      path: metadata.ref,
      old: '找不到导出',
      new: '已经找到导出',
      expect: original.etag,
    })
    await expect(
      invoke('create', { ...args, name: '陈旧引用' }),
    ).rejects.toThrow('重新读取')
    const cited = await invoke('read', {
      path: info.source,
      scope: 'content',
      version: info.sourceRevision,
    })
    expect(cited.content).toBe(original.content)
    await page.reload()
    await page.getByRole('tree', { name: '上手问题' }).waitFor()
    const after = await page.evaluate(
      (ref) =>
        window.thinkshaper.workspace().read({ path: ref, scope: 'metadata' }),
      map.ref,
    )
    expect(after.source).toBe(metadata.ref)
  } finally {
    session.dispose()
    await rm(dir, { recursive: true, force: true })
  }
})

test('本机订阅入口仅在 Mac 显示，两个客户端通过 MCP 读写和断开画布', async ({
  page,
  request,
}) => {
  const { spawn } = await import('node:child_process')
  const { randomUUID } = await import('node:crypto')
  const { createInterface } = await import('node:readline')
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const { StreamableHTTPClientTransport } =
    await import('@modelcontextprotocol/sdk/client/streamableHttp.js')
  await page.goto('/')
  await expect(page.getByTitle('在本机 Agent 中继续')).toHaveCount(0)
  expect((await request.get('/api/pi/local-agents')).status()).toBe(404)
  const key = randomUUID()
  const service = spawn(
    process.execPath,
    [new URL('../../mac/server.mjs', import.meta.url).pathname],
    {
      env: {
        ...process.env,
        THINKSHAPER_DESKTOP_PORT: '0',
        THINKSHAPER_DESKTOP_SESSION: key,
      },
      stdio: ['pipe', 'pipe', 'inherit'],
    },
  )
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
    await page.goto(origin)
    await page.getByRole('tree', { name: '体验设计' }).waitFor()
    await page.getByTitle('在本机 Agent 中继续').click()
    for (const name of ['Codex', 'Claude Code']) {
      await page.locator('.local-agent-row').filter({ hasText: name }).click()
      const field = page.getByLabel('本机启动命令')
      await expect(field).toBeVisible()
      const command = await field.inputValue()
      const endpoint = new URL(
        command.match(
          /http:\/\/127\.0\.0\.1:\d+\/api\/local-agent\/[a-f0-9-]+/,
        )[0],
      )
      const client = new Client({ name: 'canvas-test', version: '1' })
      try {
        await client.connect(new StreamableHTTPClientTransport(endpoint))
        expect((await client.listTools()).tools).toHaveLength(7)
        const result = await client.callTool({
          name: 'canvas_list',
          arguments: {},
        })
        expect(Buffer.byteLength(result.content[0].text)).toBeLessThanOrEqual(
          1400,
        )
        const created = await client.callTool({
          name: 'canvas_create',
          arguments: {
            kind: 'map',
            name: name + ' 的导图',
            description: '终端验收',
            content: '- 目录\n  - 正文',
          },
        })
        expect(created.isError).toBeFalsy()
        await expect(
          page.getByRole('tree', { name: name + ' 的导图' }),
        ).toHaveCount(1)
      } finally {
        await client.close()
      }
      await page.getByRole('button', { name: '断开', exact: true }).click()
      await expect
        .poll(async () =>
          (await request.post(endpoint.href, { data: {} })).status(),
        )
        .toBe(404)
    }
  } finally {
    service.stdin.end()
    service.kill()
  }
})

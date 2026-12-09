import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { bytes, pageRows, pageText, toolReplyBytes } from '../src/tool-budget'

test('一万条索引和长中文正文按预算逐页读完', () => {
  const rows = Array.from({ length: 10000 }, (_, i) => ({
    ref: '卡片-' + i,
    path: '很长的中文文件夹/'.repeat(5) + i + '😀.md',
  }))
  const seen = new Set<string>()
  let cursor: string | undefined,
    peak = 0
  do {
    const result = pageRows(
      rows,
      { view: 'map', files: rows.length },
      'stable',
      cursor,
    )
    peak = Math.max(peak, bytes(result))
    for (const row of result.items) {
      expect(seen.has(row.ref)).toBe(false)
      seen.add(row.ref)
    }
    cursor = result.next ?? undefined
  } while (cursor)
  expect(seen.size).toBe(rows.length)
  expect(peak).toBeLessThanOrEqual(toolReplyBytes)
  const text = '引号"、换行\n、链接\\、表情🌿'.repeat(1000)
  let offset = 0,
    output = ''
  do {
    const result = pageText(text, { kind: 'note' }, offset)
    expect(bytes(result)).toBeLessThanOrEqual(toolReplyBytes)
    output += result.content
    offset = result.nextOffset ?? 0
  } while (offset)
  expect(output).toBe(text)
  console.log('10000 entries, max compact JSON bytes:', peak)
})

test('文件的六个工具、陈旧写入、恢复单个文件和逐层预览', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const result = await page.evaluate(async () => {
    const bridge = (window as any).thinkshaper,
      a = bridge.workspace('甲'),
      b = bridge.workspace('乙')
    const path = '整理/笔记.md'
    const created = await a.write({ path, content: '第一版' })
    const original = await a.read({ path })
    await b.read({ path })
    await b.edit({ path, old: '第一', new: '第二' })
    let rejected = false
    try {
      await a.write({ path, content: '过时的草稿' })
    } catch {
      rejected = true
    }
    await a.read({ path })
    await a.move({ from: path, to: '归档/会议.md' })
    const moved = await a.read({ path: '归档/会议.md' })
    await a.delete({ path: '归档/会议.md' })
    const history = await a.list({ path: created.ref, history: true })
    await a.write({
      path,
      from: created.ref + '@' + original.etag.split('@').at(-1),
    })
    const restored = await a.read({ path })
    return {
      rejected,
      moved: moved.ref === original.ref,
      content: restored.content,
      actions: history.items.map((r: any) => r.action),
    }
  })
  expect(result).toEqual({
    rejected: true,
    moved: true,
    content: '# 第一版\n\n>',
    actions: ['删除', '移动', '修改', '新增'],
  })
  await page.locator('button[title="画布文件夹"]').click()
  await page.getByRole('button', { name: 'Agent 视图' }).click()
  await page.getByRole('button', { name: '体验设计.md' }).click()
  await page
    .locator('.agent-files')
    .getByRole('button', { name: /交互节奏/ })
    .click()
  await expect(page.locator('.agent-rows')).toContainText('创建与展开')
  await expect(page.locator('.agent-rows')).not.toContainText('空间布局')
})

test('两个窗口的编辑草稿并排选择，保留文件历史', async ({ page, context }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await page.evaluate(async () => {
    await (window as any).thinkshaper
      .workspace('甲')
      .write({ path: '共同编辑.md', content: '最初的文字' })
  })
  await page.locator('button[title="画布文件夹"]').click()
  await page.getByRole('button', { name: '文件信息 共同编辑.md', exact: true }).click()
  await page.getByRole('button', { name: '编辑', exact: true }).click()
  await page.getByLabel('文件内容').fill('窗口一的草稿')
  const other = await context.newPage()
  await other.goto('/#canvas')
  await other.getByRole('tree', { name: '体验设计' }).waitFor()
  await other.evaluate(async () => {
    const t = (window as any).thinkshaper.workspace('另一窗口')
    await t.read({ path: '共同编辑.md' })
    await t.write({ path: '共同编辑.md', content: '窗口二的修改' })
  })
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.locator('.file-conflict')).toContainText('窗口一的草稿')
  await expect(page.locator('.file-conflict')).toContainText('窗口二的修改')
  await page.getByRole('button', { name: '采用这份修改' }).click()
  await expect(page.locator('.file-conflict')).toHaveCount(0)
  await expect
    .poll(() =>
      other.evaluate(async () => {
        const t = (window as any).thinkshaper.workspace()
        return (await t.read({ path: '共同编辑.md' })).content
      }),
    )
    .toBe('# 窗口一的草稿\n\n>')
  await page.reload()
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const history = await page.evaluate(async () => {
    const t = (window as any).thinkshaper.workspace()
    return (await t.list({ path: '共同编辑.md', history: true })).items
  })
  expect(history.some((r: any) => r.action === '冲突稿')).toBe(true)
})

test('恢复已删除的文件夹同时找回子目录和子文件', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const result = await page.evaluate(async () => {
    const fs = (window as any).thinkshaper.workspace()
    await fs.write({ path: '资料/研究/摘要.md', content: '原始资料' })
    const folder = await fs.read({ path: '资料' })
    const tree = await fs.list()
    await fs.delete({ path: '资料', expect: folder.etag })
    const changes = await fs.list({ since: tree.version })
    await fs.write({ path: '资料', from: folder.ref + '@' + tree.version })
    const child = await fs.read({ path: '资料/研究/摘要.md' })
    return {
      content: child.content,
      deleted: changes.items.filter((e: any) => e.action === '删除').length,
    }
  })
  expect(result).toEqual({ content: '# 原始资料\n\n>', deleted: 3 })
})

test('同一画布的操作按作者分开记，单文件恢复追加新记录', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const result = await page.evaluate(async () => {
    const ws = (window as any).thinkshaper.workspace
    const human = ws('你'), codex = ws('Codex'), claude = ws('Claude Code')
    const a = '作者甲.md', b = '作者乙.md'
    await human.write({ path: a, content: '初稿' })
    const base = await codex.read({ path: a, scope: 'metadata' })
    await Promise.all([
      codex.write({ path: a, content: '第二版', expect: base.etag }),
      claude.write({ path: b, content: '独立资料' }),
    ])
    const readOnly = await human.list({ history: true })
    await claude.read({ path: a })
    const unchanged = await human.list({ history: true })
    await human.read({ path: a })
    await human.write({ path: a, from: base.ref + '@' + base.revision })
    const log = await human.list({ path: a, history: true })
    const other = await human.list({ path: b, history: true })
    return {
      actors: log.items.map((v: any) => [v.by, v.action]),
      restoredFrom: log.items[0].restoredFrom, base: base.revision,
      otherActor: other.items[0].by,
      ordered: log.items[0].v > other.items[0].v && other.items[0].v !== log.items[1].v,
      readUnchanged: unchanged.total === readOnly.total,
      content: (await human.read({ path: a })).content,
      otherContent: (await human.read({ path: b })).content,
    }
  })
  expect(result.actors).toEqual([['你', '恢复'], ['Codex', '修改'], ['你', '新增']])
  expect(result.restoredFrom).toBe(result.base)
  expect(result.otherActor).toBe('Claude Code')
  expect(result.ordered && result.readUnchanged).toBe(true)
  expect([result.content, result.otherContent]).toEqual(['# 初稿\n\n>', '# 独立资料\n\n>'])
})

test('画布和文件从创建起提供可独立发现、修改和恢复的描述', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const mapInfo = await page.evaluate(async () => {
    const fs = (window as any).thinkshaper.workspace()
    return fs.read({ path: '体验设计.md', scope: 'metadata' })
  })
  expect(mapInfo.description).toContain('交互节奏')
  expect(mapInfo.descriptionSource).toBe('auto')
  expect(mapInfo.content).toBeUndefined()
  await page.getByRole('button', {name:'画布页菜单'}).click()
  await page.getByRole('button', { name: '新建画布页' }).click()
  await page.getByLabel('画布页名称').fill('秋季访谈')
  await page.getByLabel('画布页描述').fill('研究首次使用者遇到的困难')
  await page.getByRole('button', { name: '创建画布页', exact: true }).click()
  await expect(page.locator('.board-title')).toContainText('秋季访谈')
  await page.waitForFunction(() => !!(window as any).thinkshaper?.workspace)
  const info = await page.evaluate(async () => {
    const fs = (window as any).thinkshaper.workspace('资料编辑')
    const board = await fs.read({ path: '.', scope: 'metadata' })
    const { ref } = await fs.write({
      path: '录入/访谈.md',
      content: '原文资料',
      description: '受访者第一次打开产品时的问题',
    })
    const read = (path: string, extra = {}) =>
      fs.read({ path, scope: 'metadata', ...extra })
    const created = await read(ref)
    const search = await fs.list({ match: '受访者第一次' })
    await fs.move({ from: ref, to: '访谈纪要.md', expect: created.etag })
    const moved = await read(ref)
    await fs.write({ path: ref, description: '', expect: moved.etag })
    let rejected = false
    try {
      await fs.write({
        path: ref,
        description: '过时的描述',
        expect: moved.etag,
      })
    } catch {
      rejected = true
    }
    const auto = await read(ref)
    const historical = await read(ref, { version: created.revision })
    await fs.write({
      path: ref,
      from: ref + '@' + created.revision,
      expect: auto.etag,
    })
    const restored = await read(ref)
    const live = await fs.read({ path: ref })
    return {
      board,
      created,
      found: search.items[0],
      moved,
      auto,
      historical,
      restored,
      rejected,
      live,
    }
  })
  expect(info.board).toMatchObject({
    name: '秋季访谈',
    description: '研究首次使用者遇到的困难',
  })
  expect(info.created).toMatchObject({
    descriptionSource: 'custom',
    by: '资料编辑',
  })
  expect(info.found).toMatchObject({
    ref: info.created.ref,
    name: '访谈.md',
    description: info.created.description,
  })
  expect(info.found.content).toBeUndefined()
  expect(info.rejected).toBe(true)
  expect(info.auto).toMatchObject({
    descriptionSource: 'auto',
    description: '',
  })
  expect(info.moved.name).toBe('访谈纪要.md')
  expect(info.moved.description).toBe(info.created.description)
  expect(info.historical.description).toBe(info.created.description)
  expect(info.restored.description).toBe(info.created.description)
  expect(info.live.content).toBe('# 原文资料\n\n> ' + info.created.description)
  await page.locator('button[title="画布文件夹"]').click()
  await page.getByRole('button', { name: '文件信息 访谈纪要.md', exact: true }).click()
  await page.getByRole('button', { name: '编辑描述' }).click()
  await page.getByLabel('文件描述').fill('用于归纳访谈里的主要问题')
  await page.getByRole('button', { name: '保存描述' }).click()
  await expect(page.locator('.file-description p')).toHaveText(
    '用于归纳访谈里的主要问题',
  )
  await page.reload()
  await expect(page.locator('.board-title')).toContainText('秋季访谈')
  await page.locator('button[title="画布文件夹"]').click()
  await page.getByRole('button', { name: 'Agent 视图' }).click()
  await expect(page.locator('.agent-purpose')).toHaveText(
    info.board.description,
  )
  await expect(page.locator('.agent-rows')).toContainText(
    '用于归纳访谈里的主要问题',
  )
  await page
    .locator('.agent-row')
    .filter({ hasText: '访谈纪要.md' })
    .getByRole('button', { name: '查看文件信息' })
    .click()
  await expect(page.locator('.agent-metadata')).toContainText(
    '用于归纳访谈里的主要问题',
  )
  await expect(page.locator('.file-body')).toHaveCount(0)
  await page.getByRole('button', { name: '打开文件' }).click()
  await expect(page.locator('.file-body')).toHaveText('# 原文资料\n\n> 用于归纳访谈里的主要问题')
})

test('文件视图可下载原件，刷新后仍可单独读取描述', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const payload = Buffer.from([1, 2, 3, 4, 5])
  await page
    .locator('input[type=file][multiple]')
    .setInputFiles({ name: '会议.wav', mimeType: 'audio/wav', buffer: payload })
  await expect(page.getByText('已添加 1 份文件')).toBeVisible()
  await page.evaluate(async () => {
    const fs = (window as any).thinkshaper.workspace()
    const path = '会议.wav'
    const original = await fs.read({ path, scope: 'metadata' })
    if (
      original.mime !== 'audio/wav' ||
      original.content !== undefined ||
      !original.description.includes('WAV')
    )
      throw Error('缺少原件元数据')
    await fs.write({
      path,
      description: '第三轮访谈的原始录音',
      expect: original.etag,
    })
    await fs.write({ path: '.thinkshaper/记录.md', content: '已有同名目录' })
    const folder = await fs.read({ path: '.thinkshaper', scope: 'metadata' })
    await fs.write({
      path: '.thinkshaper',
      description: '项目本身的资料目录',
      expect: folder.etag,
    })
  })
  await page.getByRole('button', { name: '画布文件夹', exact: true }).click()
  await page.getByPlaceholder('搜索文件').fill('会议.wav')
  await page
    .locator('.file-list')
    .getByRole('button', { name: '文件信息 会议.wav', exact: true })
    .click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载', exact: true }).click()
  expect(await readFile((await (await downloading).path())!)).toEqual(payload)
  await page.reload()
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const info = await page.evaluate(async () =>
    (window as any).thinkshaper
      .workspace()
      .read({ path: '会议.wav', scope: 'metadata' }),
  )
  expect(info).toMatchObject({
    description: '第三轮访谈的原始录音',
    sourceName: '会议.wav',
    mime: 'audio/wav',
  })
})

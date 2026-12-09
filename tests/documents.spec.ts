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
  await page.goto('/#canvas')
  const node = (name: string) =>
    page.getByRole('treeitem', { name, exact: true })
  await node('交互节奏').locator('.mind-map-face').click()
  const topic = await node('交互节奏').getAttribute('data-topic')
  const child = await node('创建与展开').getAttribute('data-topic')
  const expand = page.getByRole('button', { name: '放大查看', exact: true })
  const anchor = (await node('交互节奏').locator('.mind-map-face').boundingBox())!
  const icon = (await expand.boundingBox())!
  expect(Math.abs(icon.x + icon.width / 2 - anchor.x - anchor.width / 2)).toBeLessThan(2)
  expect(icon.y + icon.height).toBeLessThan(anchor.y)
  await expand.click()
  const dialog = page.getByRole('dialog', { name: '文档视图' })
  await expect(dialog.getByRole('heading')).toHaveCount(0)
  await expect(dialog.getByText('反馈细节')).toHaveCount(0)
  await expect(dialog.getByRole('button', {name:'Markdown', exact:true})).toHaveCount(0)
  await expect(dialog.getByRole('listitem')).toHaveCount(3)
  await dialog.getByText('交互节奏', {exact:true}).last().click()
  const source = dialog.getByRole('textbox', {name:'Markdown 正文'})
  await source.press('ControlOrMeta+a')
  await page.keyboard.insertText('- 交互手感\n  - 创建与展开\n  - 拖动与吸附')
  await source.press('Enter')
  await source.press('Tab')
  await page.keyboard.insertText('保留顺序')
  await source.press('Shift+Tab')
  await source.press('Tab')
  await dialog.getByRole('button',{name:'思维导图',exact:true}).click()
  await expect(node('交互手感')).toHaveAttribute('data-topic', topic!)
  await expect(node('创建与展开')).toHaveAttribute('data-topic', child!)
  await expect(node('反馈细节')).toBeVisible()
  const branch = () => page.evaluate(async (id) => (await (window as any).thinkshaper.workspace().read({
    path:'体验设计.md', scope:'markdown', topic:id,
  })).content, topic)
  expect(await branch()).toBe('# 交互手感\n- 创建与展开\n- 拖动与吸附\n  - 保留顺序')
  await page.reload()
  await node('创建与展开').locator('.mind-map-face').click()
  await page.keyboard.press('Space')
  await page.getByLabel('主题名称').fill('新建与展开')
  await page.getByLabel('主题名称').press('Enter')
  await node('体验设计').locator('.mind-map-face').click({button:'right'})
  await page.getByRole('menuitem', {name:'打开节点文档'}).click()
  await expect(dialog.getByText('新建与展开',{exact:true})).toBeVisible()
  await expect(dialog.getByText('反馈细节',{exact:true})).toBeVisible()
  const collapse = dialog.getByRole('button',{name:'思维导图',exact:true})
  await expect(collapse).toHaveText('')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

})

test('给附件写 Markdown 并保留原件，历史版本和冲突均可读', async ({ page }) => {
  await page.goto('/#canvas')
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
  await page.goto('/#canvas')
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
  await page.getByRole('button', {name:'放大查看'}).click()
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: '灵感' }),
  ).toBeVisible()
})

test('外部修改分支后文档保留本机草稿，重新打开能读到新版', async ({ page }) => {
  await page.goto('/#canvas')
  const face = page.getByRole('treeitem', { name: '交互节奏', exact: true })
  await face.locator('.mind-map-face').click()
  const topic = await face.getAttribute('data-topic')
  const doc = page.getByRole('dialog', { name: '文档视图' })
  await page.getByRole('button', { name: '放大查看', exact: true }).click()
  await doc.getByRole('listitem').first().locator('span').first().click()
  const raw = doc.getByRole('textbox', {name:'Markdown 正文'})
  await raw.press('ControlOrMeta+a')
  await page.keyboard.insertText('- 我的草稿')
  const description = await page.evaluate(async (topic) => {
    const fs = (window as any).thinkshaper.workspace('另一个编辑者'),
      path = '体验设计.md'
    const meta = await fs.read({ path, topic, scope: 'metadata' })
    await fs.write({
      path,
      topic,
      format: 'markdown',
      expect: meta.etag,
      content: '# 外部新标题\n> 从外部更新。\n- 创建与展开\n- 拖动与吸附',
    })
    return meta.name
  }, topic)
  expect(description).toBe('交互节奏')
  await doc.getByRole('button', {name:'思维导图', exact:true}).click()
  await expect(doc.getByRole('alert')).toContainText('文件已变化')
  await expect(doc.getByRole('list').getByText('我的草稿')).toBeVisible()
  await page.reload()
  await page.getByRole('treeitem',{name:'外部新标题', exact:true}).locator('.mind-map-face').click()
  await page.getByRole('button', { name: '放大查看', exact: true }).click()
  await expect(doc.getByRole('list').getByText('我的草稿')).toBeVisible()
  await doc.getByRole('button', {name:'思维导图', exact:true}).click()
  await doc.getByRole('button', { name: '放弃草稿，查看最新内容' }).click()
  await expect(doc.getByRole('list').getByText('外部新标题')).toBeVisible()
})

test('旧版自建 Markdown 卡原位转为便签，编辑和恢复保留引用与正文', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await expect(page.getByRole('button', { name: '新建文档' })).toHaveCount(0)
  const id = 'shape:legacy-markdown', pageId = 'page:page'
  const content = '# 设计记录\n\n- **原始正文**\n  - 保留缩进\n'
  const shape = {
    id, type: 'embed', parentId: pageId, x: 700, y: 280, rotation: 0, opacity: 1,
    isLocked: false, props: { w: 300, h: 100 },
    meta: {
      documentCard: true, documentCardLayout: 'compact', markdownFile: true,
      workspaceDescription: '设计笔记', sourceId: 'shape:interview', sourceRevision: 7,
      attachment: { name: '未命名文档.md', text: content, data: 'data:text/markdown,' + encodeURIComponent(content) },
    },
  }
  const face = {
    id, type: 'embeddable', x: shape.x, y: shape.y, width: 300, height: 100, angle: 0,
    link: 'rightoo:document/' + id, boundElements: [], groupIds: [],
    customData: { rightoo: { shape, size: { w: 300, h: 100 }, nativeX: shape.x, nativeY: shape.y, angle: 0 } },
  }
  const snapshot = { excalidraw: { version: 1, pageId, pages: [{ id: pageId, name: '画布' }],
    scenes: { [pageId]: { elements: [face], groups: [] } }, files: {} } }
  await page.locator('input[accept=".thinkshaper,.json"]').setInputFiles({
    name: '迁移验收.thinkshaper', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ snapshot, camera: { x: 0, y: 0, z: 1 } })),
  })
  const read = () => page.evaluate(async (id) => {
    const fs = (window as any).thinkshaper.workspace()
    return { meta: await fs.read({ path: id, scope: 'metadata' }), body: await fs.read({ path: id, scope: 'markdown' }) }
  }, id)
  await expect.poll(async () => (await read().catch(() => null))?.meta.kind).toBe('note')
  const before = await read()
  expect(before.meta).toMatchObject({ ref: id, path: '设计记录.md', description: '设计笔记', source: 'shape:interview', sourceRevision: 7 })
  expect(before.body.content).toBe(content)
  await expect(page.locator('[data-file-card]')).toHaveCount(0)
  await page.mouse.click(830, 330)
  await page.getByRole('button', { name: '放大查看' }).click()
  const doc = page.getByRole('dialog', { name: '文档视图' })
  await doc.getByText('原始正文', {exact: true}).click()
  const surface = doc.getByRole('textbox', { name: 'Markdown 正文' })
  await expect(surface).toBeFocused()
  await doc.getByText('原始正文', {exact:true}).evaluate(el => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
  })
  await page.keyboard.insertText('已修改')
  const changed = '# 设计记录\n\n> 设计笔记\n\n- **已修改**\n  - 保留缩进\n'
  await expect.poll(async () => (await read()).body.content).toBe(changed)
  await page.reload()
  await expect.poll(async () => (await read().catch(() => null))?.body.content).toBe(changed)
  await page.evaluate(async ({ id, rev }) => {
    const fs = (window as any).thinkshaper.workspace()
    const o = await fs.read({ path: id, scope: 'metadata' })
    await fs.write({ path: id, from: id + '@' + rev, expect: o.etag })
  }, { id, rev: before.meta.revision })
  expect((await read()).body.content).toBe(content)
})

test('旧便签保留原正文与描述，迁移到固定的标题和首段引用', async ({
  page,
}) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const id = await page.evaluate(async () => {
    const fs = (window as any).thinkshaper.workspace()
    const created = await fs.create({
      kind: 'note',
      name: '原始便签.md',
      description: '测试旧文档',
      content: '原始便签',
    })
    const boardId = localStorage.getItem('thinkshaper-active')!
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open('thinkshaper-boards')
      req.onsuccess = () => resolve(req.result)
    })
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('boards', 'readwrite')
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        const store = tx.objectStore('boards'),
          req = store.get(boardId)
        req.onsuccess = () => {
          const board = req.result,
            scene = board.snapshot.excalidraw
          const elements = scene.scenes[scene.pageId].elements
          const face = elements.find((e: any) => e.id === created.ref)
          const label = elements.find((e: any) => e.containerId === face.id)
          delete face.customData.rightoo.shape.meta.noteHeadingPrefix
          delete face.customData.rightoo.shape.meta.noteMarkdownTail
          label.originalText = label.text = '旧标题\n\n保留 **Markdown** 正文。'
          store.put(board)
        }
      })
    } finally {
      db.close()
    }
    return created.ref
  })
  // Observe the native ink sent to the renderer, including the initial restored board.
  await page.addInitScript(() => {
    Object.defineProperty(window, '__thinkshaperRender', {
      configurable: true,
      set(renderer) {
        const begin = renderer.begin
        renderer.begin = function (
          canvas: HTMLCanvasElement,
          elements: Map<string, any>,
          ...rest: any[]
        ) {
          ;(window as any).coverInk = Object.fromEntries(
            [...elements.values()]
              .filter((e) => e.containerId)
              .map((e) => [e.containerId, e.originalText]),
          )
          return begin.call(this, canvas, elements, ...rest)
        }
        Object.defineProperty(window, '__thinkshaperRender', {
          value: renderer,
          writable: true,
          configurable: true,
        })
      },
    })
  })
  await page.reload()
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await expect
    .poll(() => page.evaluate((id) => (window as any).coverInk?.[id], id))
    .toBe('旧标题')
  const source = await page.evaluate(
    async (id) =>
      (window as any).thinkshaper
        .workspace()
        .read({ path: id, scope: 'content' }),
    id,
  )
  expect(source.content).toBe('# 旧标题\n\n> 测试旧文档\n\n保留 **Markdown** 正文。')
})

test('画布内粘贴多行到便签，结束编辑后首行作封面，正文保留', async ({
  page,
}) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const tool = page
    .getByRole('navigation', { name: '画布工具' })
    .getByRole('button', { name: '便签', exact: true })
  const b = (await tool.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(820, 690, { steps: 8 })
  await page.mouse.up()
  const body = '# 新标题\n\n> 首段摘要。\n\n第一段正文。\n- 第二行'
  await page.locator('textarea.excalidraw-wysiwyg').fill(body)
  await page.keyboard.press('Escape')
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((ok) => {
          const r = indexedDB.open('thinkshaper-boards')
          r.onsuccess = () => ok(r.result)
        })
        try {
          const b = await new Promise<any>((ok) => {
            const req = db
              .transaction('boards')
              .objectStore('boards')
              .get(localStorage.getItem('thinkshaper-active')!)
            req.onsuccess = () => ok(req.result)
          })
          if (!b?.snapshot) return null
          const scene = b.snapshot.excalidraw
          return scene.scenes[scene.pageId].elements.find(
            (e: any) => !e.isDeleted && e.originalText?.startsWith('新标题'),
          )?.originalText
        } finally {
          db.close()
        }
      }),
    )
    .toBe('新标题')
  await page.mouse.dblclick(820, 690)
  const dialog = page.getByRole('dialog', { name: '文档视图' })
  await expect(dialog.getByRole('heading')).toHaveText('新标题')
  await expect(dialog.getByText('第一段正文。')).toBeVisible()
  await expect(dialog.getByRole('listitem')).toHaveText('第二行')
  const summary = dialog.getByRole('textbox', {name:'便签摘要'})
  await expect(summary).toHaveText('首段摘要。')
  await summary.fill('编辑后的小字摘要。')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.mouse.dblclick(820, 690)
  await expect(summary).toHaveText('编辑后的小字摘要。')
  await expect(dialog.getByText('第一段正文。')).toBeVisible()
})

test('导图列表调整层级时保留节点原有正文和标识', () => {
  const original = [{id:'r',parent:null,title:'总览'}, {id:'a',parent:'r',title:'甲',body:'保留这段正文。'},
    {id:'b',parent:'r',title:'乙',body:'另一份正文'}]
  expect(outlineText(original, 'r', true)).toBe('- 总览\n  - 甲\n  - 乙')
  const next = replaceBranchMarkdown(original, 'r', '- 新总览\n  - 甲\n    - 乙', true)
  expect(next.find(t => t.id === 'a')?.body).toBe('保留这段正文。')
  expect(next.find(t => t.id === 'b')).toMatchObject({parent:'a',body:'另一份正文'})
})

for (const outline of [false, true]) {
  test(`${outline ? '思维导图' : 'Markdown'} 文档点击、选字和失焦时保留排版`, async ({ page }) => {
    await page.setViewportSize({ width: 850, height: 650 })
    await page.goto('/#canvas')
    const tree = page.getByRole('treeitem', { name: '体验设计', exact: true })
    await tree.waitFor()
    const source = '# 排版验收\n\n' + '长段落内容。'.repeat(28) +
      '\n\n- **重点词**\n  - 子项目\n\n> 引用段落\n\n| 项目 | 结果 |\n| --- | --- |\n| 位置 | 表格保留 |\n'
    if (outline) await tree.locator('.mind-map-face').dblclick()
    else {
      await page.locator('input[type=file][multiple]').first().setInputFiles({
        name: '排版验收.md', mimeType: 'text/markdown', buffer: Buffer.from(source),
      })
      await page.locator('[data-file-card]').filter({ hasText: '排版验收' }).dblclick()
    }
    const dialog = page.getByRole('dialog', { name: '文档视图' })
    await expect(dialog).toHaveAttribute('data-spatial-phase', 'open')
    const words = outline ? ['体验设计', '交互节奏', '创建与展开'] : ['排版验收', '重点词', '子项目', '引用段落', '表格保留']
    const phrase = dialog.locator('main').getByText(words[1], { exact: true })
    await phrase.scrollIntoViewIfNeeded()
    const layout = () => dialog.locator('main').evaluate((main, words) => {
      const positions = words.map(word => {
        const nodes = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
        for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
          if (node.textContent !== word) continue
          const range = document.createRange()
          range.selectNodeContents(node)
          const rect = range.getBoundingClientRect()
          if (rect.width) return [rect.x, rect.y, rect.width, rect.height]
        }
        throw new Error('看不到文字 ' + word)
      })
      return { positions, scroll: main.closest('dialog')!.scrollTop }
    }, words)
    const before = await layout()
    await phrase.click()
    await expect(dialog.getByRole('textbox', {name: 'Markdown 正文'})).toBeFocused()
    expect(await layout()).toEqual(before)
    await page.keyboard.press('Shift+ArrowRight')
    expect(await layout()).toEqual(before)
    await dialog.locator('.document-bar').click({ position: { x: 5, y: 5 } })
    expect(await layout()).toEqual(before)
    if (!outline) {
      await expect(dialog.getByRole('cell', { name: '表格保留' })).toBeVisible()
      const saved = await page.evaluate(async () =>
        (await (window as any).thinkshaper.workspace().read({path:'排版验收.md', scope:'markdown'})).content)
      expect(saved).toBe(source)
    }
  })
}

test('大纲新行输入拼音和确认中文时保持同一文字起点', async ({page, browserName}) => {
  await page.goto('/#canvas')
  await page.getByRole('tree',{name:'体验设计'}).waitFor()
  await page.getByRole('navigation',{name:'工作区导航'}).getByRole('button',{name:'画布文件夹'}).click()
  const directory = page.getByRole('region',{name:'画布文件夹'})
  await directory.getByRole('button',{name:'交互节奏',exact:true}).click()
  const editor = page.getByRole('textbox',{name:'Markdown 正文'})
  await editor.getByText('拖动与吸附',{exact:true}).click()
  await editor.press('Meta+ArrowRight')
  await editor.press('Enter')
  const line = editor.locator('.cm-line').last()
  const start = await line.locator('.topic-marker').evaluate(marker => marker.getBoundingClientRect().right)
  const positions = await line.evaluateHandle(el => {
    const samples: { text:string; x:number }[] = []
    let frame: number
    function sample() {
      const nodes = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let node=nodes.nextNode(); node; node=nodes.nextNode()) {
        if (!node.textContent?.trim() || node.parentElement?.closest('.topic-marker')) continue
        const range = document.createRange()
        range.setStart(node,0)
        range.setEnd(node,1)
        samples.push({text:node.textContent, x:range.getBoundingClientRect().left})
        break
      }
      frame = requestAnimationFrame(sample)
    }
    sample()
    return () => { cancelAnimationFrame(frame); return samples }
  })
  if (browserName === 'chromium') {
    const ime = await page.context().newCDPSession(page)
    for (const text of ['z', "zhe'shi"]) {
      await ime.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length})
      await expect(line).toContainText(text)
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())))
    }
    await ime.send('Input.insertText',{text:'这是'})
    await ime.detach()
  } else {
    await page.keyboard.insertText('这是')
  }
  await expect(line).toContainText('这是')
  await expect.poll(() => page.evaluate(async () => (await (window as any).thinkshaper.workspace().read({
    path:'体验设计.md',scope:'markdown',
  })).content)).toContain('这是')
  const samples = await positions.evaluate(stop => stop())
  expect(samples.some(s => s.text.includes('这是'))).toBe(true)
  if (browserName === 'chromium') expect(samples.some(s => s.text.includes('z'))).toBe(true)
  const worst = samples.reduce((a,b) => Math.abs(a.x-start) > Math.abs(b.x-start) ? a : b)
  expect(Math.abs(worst.x-start), JSON.stringify({start,worst})).toBeLessThan(1)
})

test('双击子节点就地编辑，双击根节点进入同一份大纲', async ({page}) => {
  await page.goto('/#canvas')
  const node = (name: string) => page.getByRole('treeitem', {name, exact:true})
  await node('交互节奏').locator('.mind-map-face').dblclick()
  const input = page.getByRole('textbox', {name:'主题名称'})
  await expect(input).toBeFocused()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await input.fill('修改后的分支')
  await input.press('Enter')
  await expect(node('修改后的分支')).toBeVisible()
  await node('体验设计').locator('.mind-map-face').dblclick()
  const doc = page.getByRole('dialog', {name:'文档视图'})
  await expect(doc.getByText('修改后的分支',{exact:true})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(doc).toHaveCount(0)
})

test('便签摘要同步到文件描述，保留后续引用和正文', async ({page}) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', {name:'体验设计'}).waitFor()
  const result = await page.evaluate(async () => {
    const fs = (window as any).thinkshaper.workspace()
    const path = '访谈发现.md'
    await fs.write({path, content:'# 访谈发现\n\n> 第一段摘要\n> 第二行\n\n> 正文引用\n\n文章。'})
    const metadata = await fs.read({path, scope:'metadata'})
    await fs.write({path, description:'下一轮的重点', expect:metadata.etag})
    const updated = await fs.read({path})
    await fs.edit({path, old:'下一轮的重点', new:'行动项'})
    const edited = await fs.read({path, scope:'metadata'})
    return { metadata, updated, edited }
  })
  expect(result.metadata.description).toBe('第一段摘要 第二行')
  expect(result.updated.content).toBe('# 访谈发现\n\n> 下一轮的重点\n\n> 正文引用\n\n文章。')
  expect(result.edited.description).toBe('行动项')
})

test('文件夹和大纲共用一棵树，展开只作用于侧栏，文件和主题单击打开', async ({page}) => {
  await page.goto('/#canvas')
  const canvas = page.getByRole('tree',{name:'体验设计'})
  await canvas.waitFor()
  await page.evaluate(async () => {
    await (window as any).thinkshaper.workspace().write({path:'资料/访谈/原文.md',content:'# 访谈\n\n> 摘要\n\n保留正文'})
  })
  await page.getByRole('navigation',{name:'工作区导航'}).getByRole('button',{name:'画布文件夹'}).click()
  const panel = page.getByRole('region',{name:'画布文件夹'})
  const doc = page.getByRole('dialog',{name:'文档视图'})
  await expect(page.getByRole('navigation',{name:'工作区导航'}).getByRole('button',{name:'画布大纲'})).toHaveCount(0)
  const branchName = panel.getByRole('button',{name:'空间布局',exact:true})
  const childName = panel.getByRole('button',{name:'留白与分组',exact:true})
  const mapName = panel.getByRole('button',{name:'体验设计.md',exact:true})
  await expect(mapName).toHaveAttribute('aria-expanded','true')
  await mapName.click()
  await expect(mapName).toHaveAttribute('aria-expanded','false')
  await expect(branchName).toHaveCount(0)
  await expect(doc.locator('.document-crumbs strong')).toHaveText('体验设计')
  await panel.getByRole('button',{name:'展开 体验设计.md'}).click()
  await branchName.click()
  await expect(doc.locator('.document-crumbs strong')).toHaveText('空间布局')
  await expect(childName).toBeVisible()
  await branchName.click()
  await expect(branchName).toHaveAttribute('aria-expanded','false')
  await expect(childName).toHaveCount(0)
  await expect(doc.locator('.document-crumbs strong')).toHaveText('空间布局')
  await branchName.click()
  await expect(childName).toBeVisible()
  await expect(canvas.getByRole('treeitem',{name:'留白与分组',exact:true})).toHaveCount(0)
  await panel.getByRole('button',{name:'留白与分组',exact:true}).click()
  await expect(doc).toContainText('留白与分组')
  await page.keyboard.press('Escape')
  await expect(canvas.getByRole('treeitem',{name:'留白与分组',exact:true})).toHaveCount(0)
  const folderName = panel.getByRole('button',{name:'资料',exact:true})
  await folderName.click()
  await expect(doc.locator('.document-crumbs strong')).toHaveText('资料')
  await folderName.click()
  await expect(panel.getByRole('button',{name:'访谈',exact:true})).toHaveCount(0)
  await expect(doc.locator('.document-crumbs strong')).toHaveText('资料')
  await folderName.click()
  await panel.getByRole('button',{name:'访谈',exact:true}).click()
  await expect(doc.locator('.document-crumbs strong')).toHaveText('访谈')
  await panel.getByRole('button',{name:'原文.md',exact:true}).click()
  await expect(doc.getByRole('textbox',{name:'便签标题'})).toHaveText('访谈')
  await expect(doc).toContainText('保留正文')
  const treeBox = (await panel.locator('.file-tree-page').boundingBox())!
  const docBox = (await doc.boundingBox())!
  expect(docBox.x).toBeGreaterThanOrEqual(treeBox.x + treeBox.width - 1)
  expect(await doc.evaluate(el => el.matches(':modal'))).toBe(false)
  await doc.getByRole('textbox',{name:'便签摘要'}).fill('连续切换后也要保留')
  await mapName.click()
  await expect(mapName).toHaveAttribute('aria-expanded','false')
  await expect(doc.getByText('交互节奏',{exact:true})).toBeVisible()
  await panel.getByRole('button',{name:'原文.md',exact:true}).click()
  await expect(doc.getByRole('textbox',{name:'便签摘要'})).toHaveText('连续切换后也要保留')
  await page.keyboard.press('Escape')
  await expect(panel.getByRole('button',{name:'原文.md',exact:true})).toBeVisible()
  await expect(canvas.getByRole('treeitem',{name:'创建与展开',exact:true})).toBeVisible()
  await mapName.click()
  await expect(panel.getByRole('button',{name:'折叠 体验设计.md'})).toBeVisible()
  await expect(doc.locator('.document-crumbs strong')).toHaveText('体验设计')
  await panel.getByRole('button',{name:'折叠 体验设计.md'}).click()
  await panel.getByRole('textbox',{name:'搜索文件或主题'}).fill('拖动与吸附')
  await expect(panel.getByRole('button',{name:'拖动与吸附',exact:true})).toBeVisible()
  await panel.getByRole('textbox',{name:'搜索文件或主题'}).fill('')
  await expect(panel.getByRole('button',{name:'拖动与吸附',exact:true})).toHaveCount(0)
})

test('正文的斜杠菜单、待办、高亮块和公式可编辑并重新打开', async ({page}) => {
  const path = '竞品调研.md'
  const content = '# 竞品调研\n\n> 摘要\n\n- [ ] 确定竞品名单\n- [x] 截图归档\n\n半径 $r$。\n\n$$\nA=1\n$$\n\n`$literal$`\n\n调研结论'
  await page.goto('/#canvas')
  await page.getByRole('tree', {name:'体验设计'}).waitFor()
  await page.evaluate(args => (window as any).thinkshaper.workspace().write(args), {path,content})
  await page.getByRole('button',{name:'画布文件夹',exact:true}).click()
  const file = page.getByRole('button',{name:path,exact:true})
  await file.click()
  const body = page.getByRole('textbox',{name:'Markdown 正文',exact:true})
  const task = body.locator('.list-item').filter({hasText:'确定竞品名单'})
  const marker = task.locator('.label-wrapper'), line = task.getByText('确定竞品名单',{exact:true})
  const box = (await marker.boundingBox())!, text = (await line.boundingBox())!
  expect(Math.abs(box.y + box.height/2 - text.y - text.height/2)).toBeLessThan(8)
  await marker.click()
  await expect(marker.locator('.checked')).toBeVisible()
  await expect(body.locator('.katex')).toHaveCount(2)
  await expect(body.locator('code')).toContainText('$literal$')
  await body.locator('[data-type=math_inline]').click()
  const latex = page.locator('.milkdown-latex-inline-edit [contenteditable=true]')
  await latex.fill('2r')
  await latex.press('Enter')
  await expect(body.locator('[data-value="2r"]')).toBeVisible()
  await body.getByText('调研结论',{exact:true}).click()
  await body.press('End')
  await body.press('Enter')
  await page.keyboard.type('/')
  const menu = page.locator('.milkdown-slash-menu[data-show=true]')
  await expect(menu.getByText('表格',{exact:true})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(body).toBeVisible()
  await body.press('Backspace')
  await page.keyboard.type('/')
  await page.keyboard.insertText('高亮')
  await expect(menu.locator('.menu-group li')).toHaveCount(1)
  await expect(menu.getByText('高亮块',{exact:true})).toBeVisible()
  await page.keyboard.press('Enter')
  const callout = body.locator('blockquote').filter({hasText:'重点'})
  await page.keyboard.insertText('优先比较编辑体验')
  await expect(callout).toContainText('优先比较编辑体验')
  const saved = () => page.evaluate(async p => (await (window as any).thinkshaper.workspace().read({path:p})).content,path)
  await expect.poll(saved).toContain('> 优先比较编辑体验')
  expect(await saved()).toContain('$2r$')
  expect(await saved()).toContain('[x] 确定竞品名单')
  await page.getByRole('button',{name:'收起文档'}).click()
  await file.click()
  await expect(body.locator('blockquote strong')).toHaveText('重点')
  await expect(body.locator('[data-value="2r"]')).toBeVisible()
})

test('编辑 Markdown 表格行列，在单元格粘贴图片并在刷新后恢复', async ({page}) => {
  const path = '产品对比.md'
  await page.goto('/#canvas')
  await page.getByRole('tree', {name:'体验设计'}).waitFor()
  await page.evaluate(args => (window as any).thinkshaper.workspace().write(args), {
    path,content:'# 产品对比\n\n| 产品 | 截图 |\n| --- | --- |\n| A |  |',
  })
  const folder = page.getByRole('button',{name:'画布文件夹',exact:true})
  const file = page.getByRole('button',{name:path,exact:true})
  await folder.click()
  await file.click()
  const table = page.locator('table.children')
  const first = table.locator('td').first()
  const box = (await first.boundingBox())!
  await page.mouse.move(box.x + box.width/2,box.y + box.height-2)
  await page.locator('[data-role=x-line-drag-handle][data-show=true] button').click()
  await expect(table.locator('tr')).toHaveCount(3)
  await first.click()
  const header = (await table.locator('th').last().boundingBox())!
  await page.mouse.move(header.x + header.width/2,header.y + header.height/2,{steps:8})
  await page.mouse.move(header.x + header.width-4,header.y + header.height/2,{steps:8})
  await page.locator('[data-role=y-line-drag-handle][data-show=true] button').click()
  await expect(table.locator('th')).toHaveCount(3)
  const cell = table.locator('tr').nth(1).locator('td').last()
  await cell.click()
  await cell.evaluate(el => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4
    const raw = atob(canvas.toDataURL().split(',')[1])
    const file = new File([Uint8Array.from(raw, c=>c.charCodeAt(0))],'界面.png',{type:'image/png'})
    const data = new DataTransfer()
    data.items.add(file)
    el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))
  })
  await expect(cell.getByRole('img',{name:'界面.png'})).toBeVisible()
  await expect.poll(async () => page.evaluate(async p =>
    (await (window as any).thinkshaper.workspace().read({path:p})).content,path)).toContain('data:image/png;base64,')
  await page.reload()
  await page.getByRole('tree', {name:'体验设计'}).waitFor()
  await folder.click()
  await file.click()
  await expect(cell.getByRole('img',{name:'界面.png'})).toBeVisible()
  expect(await cell.getByRole('img',{name:'界面.png'}).evaluate((el: HTMLImageElement)=>el.naturalWidth)).toBe(4)
})

test('通过斜杠在表格单元格内选择本地图片', async ({page}) => {
  const path = '表格插图.md'
  await page.goto('/#canvas')
  await page.getByRole('tree', {name:'体验设计'}).waitFor()
  await page.evaluate(args => (window as any).thinkshaper.workspace().write(args), {
    path, content:'# 表格插图\n\n| 截图 | 说明 |\n| --- | --- |\n|  | 原型 |',
  })
  await page.getByRole('button',{name:'画布文件夹',exact:true}).click()
  await page.getByRole('button',{name:path,exact:true}).click()
  const cell = page.getByRole('cell').first()
  await cell.click()
  await page.keyboard.type('/')
  const menu = page.locator('.milkdown-slash-menu[data-show=true]')
  await menu.getByText('图片',{exact:true}).click()
  const chooser = page.waitForEvent('filechooser')
  await cell.getByText('选择图片',{exact:true}).click()
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPioAAAAASUVORK5CYII=','base64')
  await (await chooser).setFiles({name:'截图.png',mimeType:'image/png',buffer:pixel})
  const image = cell.locator('img.image-inline')
  await expect(image).toBeVisible()
  await expect.poll(()=>image.evaluate((el:HTMLImageElement)=>el.naturalWidth)).toBe(1)
  await expect.poll(async()=>page.evaluate(async p=>(await (window as any).thinkshaper.workspace().read({path:p})).content,path)).toContain('data:image/png;base64,')
})

for (const docked of [false, true]) {
  test(`命令菜单在${docked ? '文件分栏' : '窄窗口全屏文档'}中不溢出，表格命令保留同一张表`, async ({ page }) => {
    await page.setViewportSize(docked ? { width: 1150, height: 660 } : { width: 620, height: 500 })
    await page.goto('/#canvas')
    await page.getByRole('tree', { name: '体验设计' }).waitFor()
    const path = '表格菜单验收.md'
    const content = '# 表格菜单验收\n\n> 摘要\n\n正文起点\n\n| 名称 | 截图 | 对照 |\n| --- | --- | --- |\n| A | 同级 |  |\n| B |  | 保留 |\n\n' + '后续内容\n\n'.repeat(18)
    await page.locator('input[type=file][multiple]').first().setInputFiles({ name: path, mimeType:'text/markdown', buffer:Buffer.from(content) })
    if (docked) {
      await page.getByRole('button', { name: '画布文件夹', exact: true }).click()
      await page.getByRole('button', { name: path, exact: true }).click()
    } else {
      await page.locator('[data-file-card]').filter({hasText:'表格菜单验收'}).dblclick()
    }
    const dialog = page.getByRole('dialog', {name:'文档视图'})
    const body = dialog.getByRole('textbox',{name:'Markdown 正文'})
    const table = body.locator('table.children'), cell = table.getByRole('row').nth(1).getByRole('cell').last()
    const menu = dialog.locator('.milkdown-slash-menu[data-show=true]')
    const options = menu.getByRole('option')
    const fits = () => menu.evaluate(m => {
      const popup = m.getBoundingClientRect(), list = m.querySelector('.menu-groups')!.getBoundingClientRect()
      const panel = m.closest('dialog')!.getBoundingClientRect()
      const bar = m.closest('dialog')!.querySelector('header')!.getBoundingClientRect()
      return list.bottom <= popup.bottom + 1 && list.top >= popup.top - 1 && popup.left >= panel.left &&
        popup.right <= Math.min(panel.right, innerWidth) + 1 && popup.top >= bar.bottom && popup.bottom <= Math.min(panel.bottom, innerHeight) + 1
    })
    await cell.click()
    await page.keyboard.type('/')
    await expect(options).toHaveCount(4)
    await expect.poll(fits).toBe(true)
    await expect(menu.getByText('高亮块')).toHaveCount(0)
    // A candidate-confirmation Enter belongs to the input method.
    await body.evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter',isComposing:true,bubbles:true,cancelable:true})))
    await expect(menu).toBeVisible()
    await expect(cell.locator('.milkdown-image-inline')).toHaveCount(0)
    await menu.getByRole('option', {name:'在下方插入行'}).click()
    await expect(table.getByRole('row')).toHaveCount(4)
    await cell.click()
    await page.keyboard.type('/')
    await menu.getByRole('option', {name:'在右侧插入列'}).click()
    await expect(table.getByRole('columnheader')).toHaveCount(4)
    await cell.click()
    await page.keyboard.type('/')
    await menu.getByRole('option',{name:'行内公式'}).click()
    const latex = dialog.locator('.milkdown-latex-inline-edit [contenteditable=true]')
    await latex.fill('2x')
    await latex.press('Enter')
    await expect(cell.locator('[data-value="2x"]')).toBeVisible()
    await expect(table).toHaveCount(1)
    await expect(table.getByRole('cell',{name:'保留',exact:true})).toBeVisible()

    await body.getByText('正文起点',{exact:true}).click({position:{x:110,y:9}})
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    await expect(menu.getByRole('option',{name:'高亮块'})).toHaveCount(1)
    await expect.poll(fits).toBe(true)
    const initialScroll = await dialog.evaluate(el => el.scrollTop)
    for (let i=0; i<12; i++) await page.keyboard.press('ArrowDown')
    await expect.poll(() => menu.evaluate(m => {
      const list = m.querySelector('.menu-groups')!, selected = list.querySelector('[aria-selected=true]')!.getBoundingClientRect()
      return list.scrollTop > 0 && selected.bottom <= list.getBoundingClientRect().bottom + 1
    })).toBe(true)
    expect(await dialog.evaluate(el => el.scrollTop)).toBe(initialScroll)
    await dialog.locator('header').click({position:{x:40,y:10}})
    await expect(menu).toHaveCount(0)
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', {name: docked ? '收起文档' : '返回画布'}).click()
    if (docked) await page.getByRole('button', {name:path, exact:true}).click()
    else await page.locator('[data-file-card]').filter({hasText:'表格菜单验收'}).dblclick()
    await expect(table).toHaveCount(1)
    await expect(table.getByRole('row')).toHaveCount(4)
    await expect(table.getByRole('columnheader')).toHaveCount(4)
    await expect(table.locator('[data-value="2x"]')).toBeVisible()
  })
}

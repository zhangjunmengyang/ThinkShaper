import { test, expect } from '@playwright/test'
import { mkdir, writeFile, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { skillLibrary } from '../server/skills.mjs'
import { queryCodex } from '../server/codex-skills.mjs'

test('Codex 先加载插件目录再读取技能，旧版本不支持插件接口时仍能发现个人技能', async ({}, info) => {
  const cli = info.outputPath('codex.cjs')
  await writeFile(
    cli,
    `#!/usr/bin/env node
const lines = require('node:readline').createInterface({input: process.stdin})
let ready = false
lines.on('line', line => {
  const {id, method, params} = JSON.parse(line)
  if (method === 'initialized') return
  if (method === 'plugin/installed') {
    ready = true
    return console.log(JSON.stringify({id, error:{code:-32601}}))
  }
  const skills = ready && params.forceReload ? [{name: 'sample'}] : []
  console.log(JSON.stringify({id, result:{data:[{skills}]}}))
})
`,
    { mode: 0o755 },
  )
  expect(await queryCodex(cli, info.outputDir)).toEqual([{ name: 'sample' }])
  await expect(queryCodex(info.outputPath('missing'))).rejects.toThrow()
})

test('插件已启用但索引尚未就绪时，重新获取 Codex 技能', async ({}, info) => {
  const cli = info.outputPath('indexing.cjs')
  await writeFile(
    cli,
    `#!/usr/bin/env node
const lines = require('node:readline').createInterface({input: process.stdin})
let queries = 0
lines.on('line', line => {
  const {id, method} = JSON.parse(line)
  if (method === 'initialized') return
  const plugin = {id:'demo@market', remotePluginId:'demo', enabled:true, installed:true}
  let result = {}
  if (method === 'plugin/installed') result = {marketplaces:[{plugins:[plugin]}]}
  if (method === 'skills/list') result = {data:[{skills:++queries === 1 ? [] : [{pluginId:plugin.id}]}]}
  console.log(JSON.stringify({id, result}))
})
`,
    { mode: 0o755 },
  )
  expect(await queryCodex(cli, info.outputDir)).toEqual([
    { pluginId: 'demo@market' },
  ])
})

test('Codex 只读发现、同名区分、引用范围和手动刷新', async ({}, info) => {
  const paths = []
  async function add(dir, name, text, extra = {}) {
    const root = info.outputPath(dir)
    await mkdir(root, { recursive: true })
    const path = join(root, 'SKILL.md')
    await writeFile(
      path,
      '---\nname: sample\ndescription: example\n---\n' + text,
    )
    paths.push({ name, path, description: 'example', enabled: true, ...extra })
    return root
  }
  const root = await add('nested/pkg', 'sample', '第一份')
  await add('copy', 'sample', '第一份')
  await add('different', 'sample', '第二份')
  await add('plugin', 'office:PDF', '第三份', {
    interface: { displayName: 'PDF 工具' },
  })
  await add('ignored', 'off', '不可见', { enabled: false })
  await add('.system/hidden', 'system', '不可见')
  await add('collision', 'canvas-outline', '同名的外部说明')
  await symlink(root, info.outputPath('link'))
  paths.push({ name: 'linked', path: info.outputPath('link/SKILL.md') })
  await mkdir(join(root, 'references'))
  await writeFile(join(root, 'references/example.md'), '配套文档')
  await writeFile(join(root, 'run.sh'), '脚本')
  await symlink(info.outputPath('plugin'), join(root, 'outside'))
  let scans = 0
  const lib = skillLibrary(info.outputPath('config'), async () => {
    scans++
    return paths
  })
  const local = await lib.overview({ local: true })
  expect(scans).toBe(0)
  const [list] = await Promise.all([lib.list(), lib.list()])
  expect(scans).toBe(1)
  expect(list.slice(local.skills.length).map((s) => s.name)).toEqual([
    'sample',
    'sample@codex',
    'office:PDF',
    'canvas-outline@codex',
  ])
  expect(JSON.stringify(list)).not.toContain(info.outputDir)
  expect(await lib.get('sample')).toBe('第一份')
  expect(await lib.get('sample@codex')).toBe('第二份')
  expect(await lib.get('office:PDF')).toBe('第三份')
  expect(await lib.get('canvas-outline')).not.toBe('同名的外部说明')
  expect(await lib.get('sample', './')).not.toContain('run.sh')
  expect(await lib.get('sample', './references/example.md')).toBe('配套文档')
  for (const file of [
    'outside/',
    'outside/SKILL.md',
    '../SKILL.md',
    'run.sh',
  ]) {
    await expect(lib.get('sample', file)).rejects.toThrow()
  }
  paths.length = 0
  expect((await lib.overview({ refresh: true })).skills).toEqual(local.skills)
  await expect(lib.get('sample')).rejects.toThrow()
  expect(scans).toBe(2)
  const unavailable = skillLibrary(info.outputPath('config'), async () => {
    throw Error('offline')
  })
  expect((await unavailable.overview()).skills).toEqual(local.skills)
  expect((await unavailable.overview()).codexError).toContain('Codex')
})

test('按 Codex 来源筛选、刷新，插件技能可以带入画布对话', async ({ page }) => {
  const skill = {
    name: 'office:PDF',
    title: 'PDF 工具',
    description: '核对页码',
    group: 'codexPlugin',
    builtin: false,
  }
  let refreshed = false
  await page.route('**/api/skills**', (route) => {
    const params = new URL(route.request().url()).searchParams
    if (params.has('local')) return route.continue()
    if (params.has('name'))
      return route.fulfill({ json: { body: '# 检查正文' } })
    if (params.has('refresh')) refreshed = true
    return route.fulfill({ json: { skills: refreshed ? [skill] : [] } })
  })
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await page.getByRole('button', { name: '技能', exact: true }).click()
  const lib = page.getByRole('main', { name: '技能库' })
  await lib.getByRole('button', { name: 'Codex', exact: true }).click()
  await expect(lib.getByText(/未发现已启用/)).toBeVisible()
  await lib.getByTitle('刷新 Codex 技能').click()
  await lib.getByLabel('搜索技能').fill('office:pdf')
  await lib.getByRole('button', { name: /PDF 工具/ }).click()
  await expect(lib.getByText('检查正文')).toBeVisible()
  await lib.getByRole('button', { name: '在对话中使用' }).click()
  await expect(page.getByTitle('取消本次技能')).toContainText('PDF 工具')
})

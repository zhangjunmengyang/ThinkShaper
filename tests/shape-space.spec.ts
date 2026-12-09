import { test, expect } from '@playwright/test'

test('画布、画布页和技能入口各自独立，共享见闻只放入选定的页面', async ({
  page,
}) => {
  await page.goto('/#shape')
  const home = page.getByRole('main', { name: '画布总览' })
  await expect(home).toBeVisible()
  await expect(page.locator('.canvas-engine')).toHaveCount(0)
  await home.getByRole('button', { name: '新建画布' }).click()
  await page.getByLabel('画布名称').fill('交互研究')
  await page.getByLabel('画布描述').fill('比较资料收集和编辑体验')
  await page.getByRole('button', { name: '创建画布' }).click()
  const project = page.getByRole('main', { name: '画布详情' })
  await expect(project.getByRole('heading', { name: '交互研究' })).toBeVisible()
  await project.getByRole('button', { name: '新建画布页' }).click()
  await page.getByLabel('画布页名称').fill('输入方式')
  await page.getByRole('button', { name: '创建画布页' }).click()
  const canvas = page.getByRole('button', { name: '画布页菜单' })
  await expect(canvas).toContainText('输入方式')
  const second = page.url()
  await page.getByTitle('查看所属画布').click()
  await expect(project.locator('.canvas-row')).toHaveCount(2)
  await project.getByRole('button', { name: '画布见闻' }).click()
  const scope = await page.getByLabel('保存位置').inputValue()
  await page.getByRole('button', { name: '文章', exact: true }).click()
  await page.getByLabel('文章原文').fill('双指滚动的反馈')
  await page.getByRole('button', { name: '收藏见闻' }).click()
  await page
    .locator('.capture-list button')
    .filter({ hasText: '双指滚动的反馈' })
    .click()
  await page.getByRole('button', { name: '放到画布页' }).click()
  const picker = page.getByRole('dialog', { name: '选择目标画布页' })
  await expect(picker.locator('.canvas-row')).toHaveCount(2)
  await picker.getByRole('button', { name: /输入方式/ }).click()
  await expect(page).toHaveURL(second)
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await (window as any).thinkshaper.workspace().list()).items.some(
          (i: any) => i.ref === 'finds:',
        ),
      ),
    )
    .toBe(true)
  await page.getByTitle('查看所属画布').click()
  await project.getByRole('button', { name: /首页/ }).click()
  await expect(canvas).toContainText('首页')
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const w = (window as any).thinkshaper.workspace()
        return [
          (await w.list()).items.filter((i: any) => i.kind === 'note').length,
          (await w.list({ path: 'finds:' })).items.length,
        ]
      }),
    )
    .toEqual([0, 1])
  await page
    .getByRole('navigation', { name: '全局工具' })
    .getByRole('button', { name: '技能' })
    .click()
  const skills = page.getByRole('main', { name: '技能库' })
  await skills.getByLabel('搜索技能').fill('多模态')
  await skills.getByRole('button', { name: /多模态资料整理/ }).click()
  await skills.getByRole('button', { name: '在对话中使用' }).click()
  await page
    .getByRole('dialog', { name: '选择使用技能的画布页' })
    .getByRole('button', { name: /输入方式/ })
    .click()
  await expect(page.getByTitle('取消本次技能')).toContainText('多模态')
  await expect(page).toHaveURL(second)
  await page
    .getByRole('navigation', { name: '产品导航' })
    .getByRole('button', { name: '画布', exact: true })
    .click()
  await home.getByLabel('搜索画布或页面').fill('输入方式')
  await home.getByRole('button', { name: /输入方式.*交互研究/ }).click()
  await expect(page).toHaveURL(second)
  await page.reload()
  await expect(canvas).toContainText('输入方式')
  await page.getByRole('button', { name: '见闻', exact: true }).click()
  await expect(page.getByLabel('保存位置')).toHaveValue(scope)
  await page.goBack()
  await expect(canvas).toContainText('输入方式')
})

test('旧版项目保留画布、资料归属和对话 ID', async ({ page }) => {
  await page.route('**/migration-fixture', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>迁移验证</title>',
    }),
  )
  await page.goto('/migration-fixture')
  const id = '594c38b8-b92a-4e34-92c2-5b2271c762cb'
  await page.evaluate(
    (id) =>
      new Promise<void>((resolve, reject) => {
        const r = indexedDB.open('thinkshaper-boards', 3)
        r.onupgradeneeded = () => {
          const db = r.result
          db.createObjectStore('boards', { keyPath: 'id' }).put({
            id,
            title: '旧画布',
            description: '旧项目说明',
            messages: [{ role: 'user', text: '保留的对话' }],
            updated: 123,
            revision: 1,
          })
          db.createObjectStore('index', { keyPath: 'id' }).put({
            id,
            title: '旧画布',
            updated: 123,
            revision: 1,
          })
          for (const name of ['changes', 'log', 'heads']) {
            const store = db.createObjectStore(name, {
              keyPath:
                name === 'heads'
                  ? ['boardId', 'id']
                  : ['boardId', 'revision', 'id', 'action'],
            })
            store.createIndex('board', 'boardId')
            if (name !== 'heads') store.createIndex('file', ['boardId', 'id'])
          }
        }
        r.onsuccess = () => {
          r.result.close()
          resolve()
        }
        r.onerror = () => reject(r.error)
      }),
    id,
  )
  await page.goto('/#shape')
  await page.locator('.project-card-open').filter({ hasText: '旧画布' }).click()
  await expect(page.getByRole('main', { name: '画布详情' })).toContainText(
    '旧项目说明',
  )
  await page.locator('.canvas-row').click()
  await expect(page).toHaveURL(new RegExp('#canvas/' + id))
  await expect(page.locator('.message.user')).toContainText('保留的对话')
  await page.getByRole('button', { name: '见闻', exact: true }).click()
  await expect(page.getByLabel('保存位置')).toHaveValue(id)
})

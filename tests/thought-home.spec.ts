import { test, expect, type Locator } from '@playwright/test'

test('闪念首页支持记录、标签与日期回看、图片和窄窗导航', async ({ page }) => {
  await page.goto('/')
  await expect(
    page.getByRole('main', { name: '闪念工作区' }),
  ).toBeVisible()
  const scope = page.getByLabel('保存位置')
  await scope.selectOption('new')
  await page.getByLabel('新画布名称').fill('闪念首页测试')
  await page.getByRole('button', { name: '创建', exact: true }).click()
  await expect(scope).not.toHaveValue('inbox')
  const text = page.getByLabel('闪念内容')
  await text.fill('观察颜色')
  await page.getByRole('button', { name: '插入标签' }).click()
  await text.press('End')
  await text.pressSequentially('design')
  await text.press('Control+Enter')
  await expect(page.locator('.memo-card')).toHaveText(/观察颜色 #design/)
  await text.fill('第二条记录\n\n' + '一个足够长的段落。\n\n'.repeat(16))
  await page.getByLabel('选择闪念图片').setInputFiles({
    name: '笔记图片.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/dnkAAAAASUVORK5CYII=',
      'base64',
    ),
  })
  await page.getByRole('button', { name: '记下闪念' }).click()
  await expect(page.locator('.memo-card')).toHaveCount(2)
  await expect
    .poll(() =>
      page
        .locator('.memo-photo')
        .evaluate((e: HTMLImageElement) => e.naturalWidth),
    )
    .toBe(1)
  await page.getByRole('button', { name: '展开', exact: true }).click()
  await expect(
    page.getByRole('button', { name: '收起', exact: true }),
  ).toBeVisible()
  await page.locator('.memo-tags button').filter({ hasText: 'design' }).click()
  await expect(page.locator('.memo-card')).toHaveCount(1)
  await expect(page.locator('.memo-record-count')).toHaveText('2 条记录')
  await expect(page.locator('.memo-tags button')).toHaveCount(1)
  const dates = page.getByLabel('筛选记录日期')
  await dates.selectOption({ index: 1 })
  await expect(page.locator('.memo-day-group h2')).toContainText('今天')
  await expect(page.locator('.memo-filter-chip')).toContainText('#design')
  await expect(page.locator('.memo-card')).toHaveCount(1)
  await page
    .getByRole('navigation', { name: '产品导航' })
    .getByRole('button', { name: '闪念' })
    .click()
  await page.keyboard.press('Control+k')
  await expect(page.getByLabel('搜索闪念')).toBeFocused()
  await page.getByLabel('搜索闪念').fill('第二条')
  await expect(page.locator('.memo-card')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('.memo-card')).toHaveCount(2)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: '打开侧栏' })).toBeVisible()
  await page.getByRole('button', { name: '打开侧栏' }).click()
  await page
    .getByRole('navigation', { name: '产品导航' })
    .getByRole('button', { name: '画布', exact: true })
    .click()
  await expect(page.getByRole('main', { name: '画布总览' })).toBeVisible()
  await page.goBack()
  await expect(page.getByLabel('闪念内容')).toBeVisible()
})

test('闪念统计和标签检索涵盖分页后的记录，保持画布归属', async ({
  request,
  baseURL,
}) => {
  const scope = crypto.randomUUID()
  const url = '/api/collection?kind=thought&scope=' + scope
  for (let i = 0; i < 26; i++) {
    const saved = await request.post(url, {
      headers: { Origin: baseURL! },
      data: { note: i ? '普通记录 ' + i : '#独立标签 #独立标签' },
    })
    expect(saved.status()).toBe(201)
  }
  const summary = await (await request.get(url + '&view=activity')).json()
  expect(summary.count).toBe(26)
  expect(summary.tags).toEqual([['独立标签', 1]])
  const first = await (await request.get(url + '&view=timeline')).json()
  expect(first.items).toHaveLength(24)
  const second = await (
    await request.get(url + '&view=timeline&before=' + first.next)
  ).json()
  expect(second.items).toHaveLength(2)
  const filtered = await (
    await request.get(
      url + '&view=timeline&tag=' + encodeURIComponent('独立标签'),
    )
  ).json()
  expect(filtered.items.map((i: { note: string }) => i.note)).toEqual([
    '#独立标签 #独立标签',
  ])
  const other = await request.get(
    '/api/collection?kind=thought&scope=' +
      crypto.randomUUID() +
      '&view=activity',
  )
  expect((await other.json()).count).toBe(0)
})

const leadingText: Record<string, string> = {
  闪念: '.memo-location span',
  见闻: '.capture-location span',
  画布: '.catalog-tabs button',
  技能: '.skill-search input',
}

async function textLeft(item: Locator) {
  return item.first().evaluate((el) => {
    if (el instanceof HTMLInputElement) {
      const style = getComputedStyle(el)
      return el.getBoundingClientRect().left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth)
    }
    const range = document.createRange()
    range.selectNodeContents(el)
    return range.getBoundingClientRect().left
  })
}

test('四个工作区共用常驻侧栏，切换和返回保留位置、标签与归属', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1110, height: 823 })
  await page.goto('/')
  await page.getByLabel('保存位置').selectOption('new')
  await page.getByLabel('新画布名称').fill('导航验证')
  await page.getByRole('button', { name: '创建', exact: true }).click()
  await expect(page.getByLabel('保存位置')).not.toHaveValue('inbox')
  const selectedScope = await page.getByLabel('保存位置').inputValue()
  await page.getByLabel('闪念内容').fill('侧栏回看 #侧栏测试')
  await page.getByRole('button', { name: '记下闪念' }).click()
  const side = page.getByRole('complementary', { name: '工作空间侧栏' })
  const tag = side.getByRole('button', { name: /侧栏测试/ })
  await expect(tag).toBeVisible()
  const original = await side.elementHandle()
  const metrics = () =>
    side.locator('.workspace-brand, nav button').evaluateAll((elements) =>
      elements.map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        const { fontFamily, fontSize, paddingInlineStart } =
          getComputedStyle(el)
        return { x, y, width, height, fontFamily, fontSize, paddingInlineStart }
      }),
    )
  const initial = await metrics()
  const desktopTextLeft = await textLeft(page.locator(leadingText.闪念))
  for (const [nav, title] of [
    ['见闻', '见闻工作区'],
    ['画布', '画布总览'],
    ['技能', '技能库'],
    ['闪念', '闪念工作区'],
  ]) {
    const button = side.getByRole('button', { name: nav, exact: true })
    await button.click()
    await expect(page.getByRole('main', { name: title })).toBeVisible()
    await expect(button).toHaveAttribute('aria-current', 'page')
    await expect(page.locator('.workspace-content h1')).toHaveCount(0)
    expect(await textLeft(page.locator(leadingText[nav]))).toBeCloseTo(desktopTextLeft, 0)
    expect(await metrics()).toEqual(initial)
    expect(
      await original!.evaluate(
        (el) => el === document.querySelector('#workspace-sidebar'),
      ),
    ).toBe(true)
    await expect(tag).toBeVisible()
  }
  await page.goBack()
  await expect(page.getByRole('main', { name: '技能库' })).toBeVisible()
  await tag.click()
  await expect(page.getByLabel('保存位置')).toHaveValue(selectedScope)
  await expect(page.locator('.memo-card')).toContainText('侧栏回看')
  await expect(page.locator('.memo-filter-chip')).toHaveText('#侧栏测试')
  await page.setViewportSize({ width: 390, height: 844 })
  const menu = page.getByRole('button', { name: '打开侧栏' })
  const anchor = await menu.boundingBox()
  const mobileTextLeft = await textLeft(page.locator(leadingText.闪念))
  for (const [nav, title] of [
    ['画布', '画布总览'],
    ['见闻', '见闻工作区'],
    ['技能', '技能库'],
    ['闪念', '闪念工作区'],
  ]) {
    await menu.click()
    await side.getByRole('button', { name: nav, exact: true }).click()
    await expect(page.getByRole('main', { name: title })).toBeVisible()
    await expect(side).toBeHidden()
    expect(await textLeft(page.locator(leadingText[nav]))).toBeCloseTo(mobileTextLeft, 0)
    expect(await menu.boundingBox()).toEqual(anchor)
  }
})

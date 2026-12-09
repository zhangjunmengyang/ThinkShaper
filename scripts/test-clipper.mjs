// 用独立 Chrome 配置和临时资料库贯通扩展、目录选择、入库与见闻页面。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer, request } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { once } from 'node:events'
import { chromium } from '@playwright/test'

const temp = await mkdtemp(join(tmpdir(), 'thinkshaper-clip-test-'))
const receiver = spawn(process.execPath, ['mac/server.mjs', '--port', '0'], {
  env: { ...process.env, THINKSHAPER_COLLECTION_DIR: temp },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const article = '<article><h1>剪藏集成样本</h1><p>' + ('A source document should retain its structured evidence. '.repeat(12)) +
  '</p><h2>结构化采集</h2><p>保存这一段原文和图片来源。</p><figure><img alt="diagram" width="96" height="64" src="/diagram.png"><figcaption>采集流程示意图。</figcaption></figure><table><tr><th>字段</th><th>值</th></tr><tr><td>name</td><td>sample</td></tr></table><pre><code>one\n  two</code></pre></article>'
const fixture = createServer((req,res) => {
  if (req.url === '/diagram.png') return res.writeHead(200, {'Content-Type':'image/png'}).end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAAe0lEQVR4nO3QMQ0AIADAMMxhAQv4d4ADHg52NJmApWOurUvj+0E8QIAAAQIUDhAgQIAAhQMECBAgQOEAAQIECFA4QIAAAQIUDhAgQIAAhQMECBAgQOEAAQIECFA4QIAAAQIUDhAgQIAAhQMECBAgQOEAAQIECFA4QIDeOk2qMWm0doHhAAAAAElFTkSuQmCC', 'base64'))
  res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end('<!doctype html><title>剪藏集成样本</title>' + article)
})
let ctx, gateway
try {
  const [ready] = await once(receiver.stdout,'data')
  const port = Number(String(ready).match(/READY (\d+)/)[1])
  const isolated = 'http://127.0.0.1:' + port
  fixture.listen(0,'127.0.0.1')
  await once(fixture,'listening')
  const sourceURL = 'http://127.0.0.1:' + fixture.address().port + '/article'
  const ext = resolve('release/ThinkShaper-Clipper')
  // Route the extension's fixed loopback ports only inside this disposable browser.
  // Rewrite Host to the isolated server's own port so its production Host check stays enabled.
  gateway = createServer((req, res) => {
    const upstream = request(new URL(req.url, isolated), {
      method: req.method, headers: { ...req.headers, host: new URL(isolated).host },
    }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res) })
    upstream.on('error', () => res.writeHead(502).end())
    req.pipe(upstream)
  })
  gateway.listen(0,'127.0.0.1')
  await once(gateway,'listening')
  const bridgePort = gateway.address().port
  ctx = await chromium.launchPersistentContext(join(temp, 'chrome'), {
    headless:true, channel:'chromium', executablePath:process.env.CHROME_TEST_BINARY || undefined,
    args:['--disable-extensions-except=' + ext,'--load-extension=' + ext,
      '--host-resolver-rules=MAP 127.0.0.1:4776 127.0.0.1:' + bridgePort + ', MAP 127.0.0.1:4786 127.0.0.1:' + bridgePort],
  })
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker')
  const app = await ctx.newPage()
  await app.goto(isolated + '/#shape')
  await app.getByRole('button',{name:'新建画布',exact:true}).click()
  const title = '验证画布 ' + crypto.randomUUID()
  await app.getByLabel('画布名称').fill(title)
  await app.getByRole('button',{name:'创建画布',exact:true}).click()
  await app.getByRole('heading',{name:title}).waitFor()
  const source = await ctx.newPage()
  await source.goto(sourceURL)
  const admin = await ctx.newPage()
  await admin.goto(new URL('/options.html', sw.url()).href)
  await source.bringToFront()
  await sw.evaluate(() => chrome.action.openPopup())
  // Toolbar popups are Chrome extension views rather than regular Playwright pages.
  await admin.waitForFunction(name => chrome.extension.getViews({type:'popup'})
    .some(w => Array.from(w.document.querySelectorAll('option')).some(o => o.text === name)), title)
  const id = await admin.evaluate(name => {
    const doc = chrome.extension.getViews({type:'popup'})[0].document
    const select = doc.querySelector('select')
    const id = Array.from(select.options).find(o => o.text === name).value
    select.value = id
    doc.querySelector('button').click()
    return id
  }, title)
  await admin.waitForFunction(() => chrome.extension.getViews({type:'popup'})[0]?.document
    .querySelector('button')?.textContent === '完成')
  await admin.evaluate(() => chrome.extension.getViews({type:'popup'})[0].close())
  const tab = await sw.evaluate(async url => (await chrome.tabs.query({})).find(t => t.url === url).id, sourceURL)
  const ui = await ctx.newPage()
  await ui.goto(new URL('/clip.html?tabs=' + tab, sw.url()).href)
  const select = ui.getByRole('combobox')
  const mainApi = (scope) => isolated + '/api/collection?kind=find&scope=' + scope
  for (const scope of [id,'inbox']) {
    await select.selectOption(scope)
    await ui.getByRole('button',{name:'收藏',exact:true}).click()
    await ui.getByRole('button',{name:'完成',exact:true}).waitFor({timeout:20000})
    assert.equal((await (await fetch(mainApi(scope))).json()).items.length,1)
    await ui.reload()
  }
  await app.getByRole('button',{name:'画布见闻',exact:true}).click()
  const row = app.locator('.capture-row-open').filter({hasText:'剪藏集成样本'})
  await row.click()
  await app.locator('.capture-source').getByText('保存这一段原文和图片来源。',{exact:true}).waitFor()
  const material = app.getByRole('link',{name:'下载网页素材包'})
  const packet = await (await fetch(isolated + await material.getAttribute('href'))).json()
  assert.equal(packet.url,sourceURL)
  assert.match(packet.content.body_markdown,/结构化采集/)
  assert.ok(packet.attachments.some(a => a.kind === 'image' && a.url.endsWith('/diagram.png')))
  const detail = await (await fetch(isolated + '/api/collection/' + (await (await fetch(mainApi(id))).json()).items[0].id + '?scope=' + id)).json()
  assert.equal(detail.clip.images.length, 1)
  const localImage = detail.clip.images[0].local
  assert.ok(localImage, 'image bytes must have reached the receiver')
  assert.equal((await fetch(isolated + localImage.replace('scope=' + id, 'scope=inbox'))).status, 404)
  // Re-open the saved clip with its original site unavailable and browser image cache cold.
  await app.route(sourceURL.replace('/article','/**'), route => route.abort())
  await app.getByRole('button',{name:'返回列表'}).click()
  await app.locator('.capture-row-open').filter({hasText:'剪藏集成样本'}).click()
  const image = app.locator('.clip-article img').first()
  await image.scrollIntoViewIfNeeded()
  await app.waitForFunction(() => document.querySelector('.clip-article img')?.naturalWidth > 0)
  assert.equal(new URL(await image.getAttribute('src'),isolated).href, isolated + localImage)
  assert.equal(await app.locator('.clip-article table td').last().textContent(), 'sample')
  assert.match(await app.locator('.clip-article pre').textContent(), /one\n  two/)
  const second = await ctx.newPage()
  await second.goto(sourceURL + '?variant=2')
  const other = await sw.evaluate(async url => (await chrome.tabs.query({})).find(t => t.url === url).id, second.url())
  await ui.goto(new URL('/clip.html?tabs=' + [tab, other].join(','), sw.url()).href)
  await select.selectOption(id)
  await ui.getByRole('button', {name:'收藏', exact:true}).click()
  await ui.getByRole('button', {name:'完成', exact:true}).waitFor()
  assert.equal((await (await fetch(mainApi(id))).json()).items.length, 2)
  assert.equal((await (await fetch(mainApi('inbox'))).json()).items.length, 1)
  assert.equal((await fetch(isolated + '/api/clipper/destinations',{method:'POST',headers:{Origin:sourceURL}})).status,403)
  console.log('通过：Chrome 工具栏剪藏、未分类与画布、批量与重复剪藏、原文和附件回读、来源隔离。')
} finally {
  await ctx?.close()
  gateway?.close()
  fixture.close()
  receiver.kill()
  await once(receiver,'exit').catch(() => {})
  await rm(temp,{recursive:true,force:true})
}

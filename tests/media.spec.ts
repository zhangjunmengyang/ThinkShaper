import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

test('图片拖入画布，视频从工具栏插入、原位播放和拖动，刷新后仍可回放', async ({ page }) => {
  await page.goto('/#canvas')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const rail = page.getByRole('navigation', { name: '画布工具' })
  const picker = rail.getByRole('button', { name: '添加图片' })
  const from = (await picker.boundingBox())!
  async function dragPicker() {
    const opened = page.waitForEvent('filechooser')
    await page.mouse.move(from.x+from.width/2,from.y+from.height/2)
    await page.mouse.down()
    await page.mouse.move(820,420,{steps:8})
    await page.mouse.up()
    return opened
  }
  const image = await dragPicker()
  expect(await image.element().getAttribute('accept')).toBe('image/*')
  await image.setFiles([])
  const picked = await dragPicker()
  await picked.setFiles({name:'拖入组件.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jClsAAAAASUVORK5CYII=','base64')})
  await expect.poll(() => page.evaluate(async () => (await (window as any).thinkshaper.workspace().list({kind:'image'})).total)).toBe(1)
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 100; canvas.height = 80
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#498d83'
    ctx.fillRect(0, 0, 100, 80)
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!)))
    const transfer = new DataTransfer()
    transfer.items.add(new File([blob], '色样.png', {type:'image/png'}))
    document.querySelector('.canvas-engine')!.dispatchEvent(new DragEvent('drop', {
      bubbles:true, cancelable:true, dataTransfer:transfer, clientX:800, clientY:230,
    }))
  })
  await expect.poll(() => page.evaluate(async () => (await (window as any).thinkshaper.workspace().list({kind:'image'})).total)).toBe(2)
  const videoPicker = page.waitForEvent('filechooser')
  await rail.getByRole('button', { name: '添加视频' }).click()
  const chooser = await videoPicker
  expect(await chooser.element().getAttribute('accept')).toContain('video/*')
  await chooser.setFiles({ name:'分镜.mp4', mimeType:'video/mp4', buffer:await readFile(path.resolve('tests/fixtures/canvas-clip.mp4')) })
  const card = page.locator('.canvas-video')
  const original = (await card.boundingBox())!
  await card.getByRole('button',{name:'播放 分镜.mp4'}).click()
  await expect.poll(() => card.locator('video').evaluate(el => el.currentTime)).toBeGreaterThan(0.05)
  const caption = card.locator('.canvas-video-caption')
  const start = (await caption.boundingBox())!
  await page.mouse.move(start.x+25,start.y+start.height/2)
  await page.mouse.down()
  await page.mouse.move(start.x+100,start.y+start.height/2+30,{steps:8})
  await page.mouse.up()
  await expect.poll(async () => Math.round((await card.boundingBox())!.x-original.x)).toBe(75)
  await caption.dblclick()
  const doc = page.getByRole('dialog', {name:'文档视图'})
  await expect(doc.locator('video')).toBeVisible()
  await doc.getByRole('textbox', {name:'Markdown 正文'}).click()
  await page.keyboard.insertText('## 分镜笔记\n\n保留原件。')
  const collapse = doc.getByRole('button',{name:'返回画布'})
  await expect(collapse).toHaveText('')
  await collapse.click()
  await expect(doc).toHaveCount(0)
  await page.reload()
  await expect(card).toBeVisible()
  const info = await page.evaluate(async () => {
    const fs = (window as any).thinkshaper.workspace()
    return {
      kind:(await fs.read({path:'分镜.mp4',scope:'metadata'})).kind,
      notes:(await fs.read({path:'分镜.mp4',scope:'markdown'})).content,
      image:(await fs.read({path:'色样.png',scope:'source'})).content,
    }
  })
  expect(info).toMatchObject({kind:'video', notes:'## 分镜笔记\n\n保留原件。'})
  expect(info.image).toMatch(/^data:image\/png/)
  await card.getByRole('button',{name:'播放 分镜.mp4'}).click()
  await expect.poll(() => card.locator('video').evaluate(el => el.currentTime)).toBeGreaterThan(0.05)
})

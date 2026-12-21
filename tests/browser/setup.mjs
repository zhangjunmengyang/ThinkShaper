import { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chromium, webkit, expect } from '@playwright/test'
const errors = []
let browser
before(async () => {
  browser =
    process.env.THINKSHAPER_BROWSER === 'webkit'
      ? await webkit.launch()
      : await chromium.launch({ channel: process.env.THINKSHAPER_CHROME || 'chrome' })
})
after(async () => {
  await browser?.close()
  assert.deepEqual(errors, [])
})
async function page(width = 1440, height = 900) {
  const p = await browser.newPage({ viewport: { width, height } })
  p.setDefaultTimeout(4000)
  p.on('pageerror', (e) => errors.push(e.message))
  return p
}
async function inlineText(p, value, label = '正文') {
  const input = p.getByLabel(label, { exact: true })
  await expect(input).toBeFocused()
  await expect(p.locator('dialog')).toHaveCount(0)
  await input.fill(value)
  await input.press('Enter')
  await expect(input).toHaveCount(0)
  await waitForCamera(p)
}
async function waitForCamera(p) {
  await p.locator('.world').evaluate(async (el) => {
    let last = '',
      stable = 0
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => requestAnimationFrame(r))
      if (last === el.style.transform) stable++
      else stable = 0
      if (stable === 4) return
      last = el.style.transform
    }
    throw Error('Camera never settled')
  })
}
const cameraState = (p) =>
  p.locator('.world').evaluate((el) => {
    const m = new DOMMatrixReadOnly(getComputedStyle(el).transform)
    return { x: m.e, y: m.f, z: m.a }
  })

export { browser, page, inlineText, waitForCamera, cameraState, expect }

import { chromium } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { strict as assert } from 'node:assert'
const folder = process.argv[2] ?? 'dist'
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.setDefaultTimeout(5000)
  await page.goto(pathToFileURL(folder + '/Signal Lab.html').href)
  const samples = await page.evaluate(async () => {
    const results = []
    const button = document.querySelector('[aria-label=Frequency]')
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    const next = () => new Promise((resolve) => requestAnimationFrame(resolve))
    await next()
    for (let i = 0; i < 140; i++) {
      const start = performance.now()
      setter.call(button, String((i % 120) * 5 + 100))
      button.dispatchEvent(new Event('input', { bubbles: true }))
      await next()
      if (i >= 20) results.push(performance.now() - start)
    }
    return results.sort((a, b) => a - b)
  })
  assert.equal(await page.locator('.lab-pitch').textContent(), '195 Hz')
  console.log(browser.version(), 'Headless Chromium, 120 input to next frame intervals (ms)', {
    p50: samples[60],
    p95: samples[114],
    p99: samples[118],
  })
  await page.goto(pathToFileURL(folder + '/Panel appearance.html').href)
  const appearance = page.getByRole('complementary', { name: 'Panel appearance' })
  await appearance.getByRole('combobox', { name: 'Surface' }).selectOption('acrylic')
  assert.equal(await page.locator('[data-group="scope"]').getAttribute('data-material'), 'acrylic')
  await appearance.getByRole('button', { name: 'Reset styles' }).click()
  assert.equal(await page.locator('[data-group="scope"]').getAttribute('data-material'), 'glass')
  console.log('Offline appearance editor applied and reset a material.')
  await page.goto(pathToFileURL(folder + '/Scratchpad.html').href)
  const editor = page.locator('textarea')
  await editor.fill('All windows share this draft.')
  assert.equal(await page.locator('output').textContent(), '5 words')
  const preview = await page.locator('.pad:is(p)').elementHandle()
  for (let i = 0; i < 50; i++) {
    const awaited = page.waitForEvent('popup')
    await page.locator('[data-group="preview"] [data-action=extract]').click()
    const popup = await awaited
    await editor.fill('Round ' + i)
    assert.equal(await popup.locator('p.pad').textContent(), 'Round ' + i)
    await popup.close()
    await page.waitForSelector('p.pad')
    assert.equal(await page.locator('p.pad').textContent(), 'Round ' + i)
  }
  assert(await preview.evaluate((el) => el === document.querySelector('p.pad')))
  assert.equal(page.context().pages().length, 1)
  assert.deepEqual(errors, [])
  console.log('50 pop-outs, edits and recoveries retained the original DOM node and content.')
} finally {
  await browser.close()
}

import { test as base, expect } from '@playwright/test'

export { expect }
export const test = base.extend({
  lab: async ({ page, context, baseURL }, use) => {
    const errors = []
    const listen = (p) => p.on('pageerror', (e) => errors.push(String(e)))
    listen(page)
    context.on('page', listen)
    await page.goto(baseURL)
    await expect(page.locator('.lab-heading')).toBeVisible()
    await use(page)
    expect(errors).toEqual([])
  },
})
export const tab = (p, id) => p.locator('.dx-tab[data-tab="' + id + '"]')
export const panel = (p, id) => p.locator('.dx-body[data-panel="' + id + '"]')
export const group = (p, id) => p.locator('.dx-group[data-group="' + id + '"]')
export const btn = (p, name) => p.getByRole('button', { name, exact: true })
export const option = (p, name) => p.getByRole('menuitem', { name, exact: true })
export const menu = (p, id) => group(p, id).locator('[data-action=menu]').click()
export const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('dex.signal.v1.layout')))
export async function child(page, id) {
  const popup = page.waitForEvent('popup')
  await group(page, id).locator('[data-action=extract]').click()
  const other = await popup
  await expect(panel(other, id)).toBeVisible()
  return other
}

export async function drag(p, source, target, rx = 0.5, ry = 0.5) {
  const a = await source.boundingBox(),
    b = await target.boundingBox()
  await p.mouse.move(a.x + 10, a.y + 14)
  await p.mouse.down()
  await p.mouse.move(a.x + 26, a.y + 25, { steps: 5 })
  await p.mouse.move(b.x + rx * b.width, b.y + ry * b.height, { steps: 12 })
  await expect(p.locator('.dx-target')).toBeVisible()
}
export async function shift(p, item, x, y, release = true) {
  const b = await item.boundingBox()
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await p.mouse.down()
  await p.mouse.move(b.x + b.width / 2 + x, b.y + b.height / 2 + y, { steps: 6 })
  if (release) await p.mouse.up()
}

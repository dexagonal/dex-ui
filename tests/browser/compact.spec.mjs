import { test, expect, panel, btn, menu, option, state } from './fixtures.mjs'
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
const item = (p, id) => p.locator('.dx-nav-tab[data-tab="' + id + '"]')

test('a phone keeps the active panel visible while editing a companion sheet', async ({ lab: p }) => {
  await expect(p.locator('.dx-group')).toHaveCount(1)
  await expect(p.locator('.dx-nav-tab')).toHaveCount(5)
  await item(p, 'library').tap()
  await p.getByText('Deep current').tap()
  await item(p, 'scope').tap()
  await expect(p.locator('h1')).toHaveText('Deep current')
  await btn(p, 'Open a second panel').tap()
  await btn(p, 'Controls').tap()
  await expect(panel(p, 'controls')).toBeVisible()
  await expect(panel(p, 'scope')).toBeVisible()
  await p.locator('[aria-label=Frequency]').press('ArrowRight')
  await expect(p.locator('.lab-pitch')).toHaveText('145 Hz')
  await p.locator('.dx-header [data-action=dismiss]').tap()
  await expect(panel(p, 'controls')).toBeHidden()
  await expect(panel(p, 'scope')).toBeVisible()
  await item(p, 'notes').tap()
  await expect(p.locator('textarea')).toBeVisible()
})

test('a phone draft and dock survive tablet comparison and the return to compact mode', async ({
  lab: p,
}) => {
  await item(p, 'notes').tap()
  await p.locator('textarea').fill('keep this edit')
  const original = await state(p)
  await p.setViewportSize({ width: 1060, height: 768 })
  await expect(p.locator('.dx-group')).toHaveCount(4)
  await expect(p.locator('textarea')).toHaveValue('keep this edit')
  expect(await state(p)).toEqual(original)
  await menu(p, 'notes')
  await option(p, 'Compare panels…').tap()
  await btn(p, 'Scope').tap()
  await expect(p.locator('.dx-group')).toHaveCount(2)
  await expect(panel(p, 'notes')).toBeVisible()
  await expect(panel(p, 'scope')).toBeVisible()
  await p.setViewportSize({ width: 346, height: 668 })
  await expect(p.locator('.dx-group')).toHaveCount(1)
  await expect(p.locator('textarea')).toHaveValue('keep this edit')
  expect(await state(p)).toEqual(original)
})

test('touch reorders the phone switcher independently from the wide document', async ({
  lab: p,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'CDP touch gesture')
  const session = await p.context().newCDPSession(p)
  const a = await item(p, 'scope').boundingBox(),
    b = await item(p, 'notes').boundingBox()
  const send = (type, x) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y: a.y + a.height / 2, id: 1 }],
    })
  const start = a.x + a.width / 2,
    end = b.x + b.width * 0.75
  await send('touchStart', start)
  for (let i = 1; i <= 9; i++) await send('touchMove', start + ((end - start) * i) / 9)
  await expect(p.locator('.dx-target')).toHaveAttribute('data-line', 'true')
  await send('touchEnd', end)
  await expect(p.locator('.dx-nav-tab').nth(3)).toHaveText('Scope')
  await p.reload()
  await expect(p.locator('.dx-nav-tab').nth(3)).toHaveText('Scope')
  await p.setViewportSize({ width: 1024, height: 740 })
  await expect(p.locator('.dx-tab').nth(1)).toHaveText('Scope')
})

test('dropping on a compact panel or pressing Float preserves the dock', async ({
  lab: p,
  browserName,
}) => {
  await item(p, 'library').tap()
  await item(p, 'scope').tap()
  const original = await state(p)
  await p.keyboard.press('Alt+Shift+KeyF')
  await expect(p.locator('.dx-toast')).toContainText('unavailable')
  expect(await state(p)).toEqual(original)
  if (browserName !== 'chromium') return
  const session = await p.context().newCDPSession(p)
  const bar = await p.locator('.dx-title-space').boundingBox()
  const x = bar.x + bar.width * 0.56
  const send = (type, y) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
    })
  await send('touchStart', bar.y + bar.height / 2)
  await send('touchMove', bar.y + bar.height + 20)
  await send('touchMove', bar.y + 250)
  await expect(p.locator('.dx-ghost:visible')).toHaveText('Scope')
  await expect(p.locator('.dx-target')).toHaveAttribute('data-invalid', 'true')
  await send('touchEnd', bar.y + 250)
  await expect(p.locator('.dx-ghost')).toBeHidden()
  expect(await state(p)).toEqual(original)
})

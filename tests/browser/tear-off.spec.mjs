import { test, expect, tab, panel, group, btn, menu, option, state, child } from './fixtures.mjs'

async function start(page, id, handle = 'tab') {
  await page.bringToFront()
  const item = handle === 'tab' ? tab(page, id) : group(page, id).locator('.dx-header')
  const box = await item.boundingBox()
  const x = Math.floor(box.x + box.width * (handle === 'tab' ? 0.5 : 0.62))
  const y = Math.floor(box.y + box.height * 0.5)
  if (handle === 'title')
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).className, [x, y])).toBe(
      'dx-title-space',
    )
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 16, y + 20, { steps: 4 })
  return { x, y }
}

async function outside(page, dx = 280, y = 425) {
  const x = page.viewportSize().width + dx
  await page.mouse.move(x, y)
  await expect(page.locator('.dx-guide')).toHaveText('Release to open a new window')
  await expect(page.locator('.dx-guide')).toBeVisible()
  await expect(page.locator('.dx-target')).toBeHidden()
  await expect(page.locator('.dx-ghost:visible')).toHaveCount(1)
  return { x, y }
}

test('releasing the title outside opens one window under the grab and preserves the live editor', async ({
  lab: p,
  browserName,
}) => {
  test.skip(browserName === 'firefox', 'Firefox automation does not send releases past the viewport')
  await tab(p, 'notes').click()
  await p.locator('textarea').fill('keep this edit')
  await p.evaluate(() => {
    const open = window.open
    window.requests = []
    window.open = function (...args) {
      window.requests.push(Object.fromEntries(args[2].split(',').map((s) => s.split('='))))
      return open.apply(this, args)
    }
  })
  const before = await group(p, 'notes').boundingBox()
  const from = await start(p, 'notes', 'title')
  const to = await outside(p)
  expect(await p.evaluate(() => window.requests)).toEqual([])
  const opened = p.waitForEvent('popup')
  await p.mouse.up()
  const a = await opened
  await expect(a.locator('textarea')).toHaveValue('keep this edit')
  await expect(panel(p, 'notes')).toHaveCount(0)
  await expect(panel(p, 'spectrum')).toBeVisible()
  const { requests, x, y } = await p.evaluate(() => ({
    requests: window.requests,
    x: screenX,
    y: screenY + outerHeight - innerHeight,
  }))
  expect(requests).toHaveLength(1)
  expect(+requests[0].left).toBeCloseTo(Math.round(x + to.x - from.x + before.x - 10), 0)
  expect(+requests[0].top).toBeCloseTo(Math.round(y + to.y - from.y + before.y - 10), 0)
  await a.locator('textarea').fill('edit in the new window')
  await btn(p, 'Undo layout').click()
  await expect.poll(() => a.isClosed()).toBe(true)
  await expect(p.locator('textarea')).toHaveValue('edit in the new window')
  const redo = p.waitForEvent('popup')
  await btn(p, 'Redo layout').click()
  const b = await redo
  await expect(b.locator('textarea')).toHaveValue('edit in the new window')
  await b.close()
  await expect(p.locator('textarea')).toHaveValue('edit in the new window')
  expect((await state(p)).windows).toHaveLength(1)
})

test('the last point wins, and Escape, app chrome and a blocked popup preserve the source', async ({
  lab: p,
  browserName,
}) => {
  test.skip(browserName === 'firefox', 'Firefox automation does not send releases past the viewport')
  await p.evaluate(() => {
    window.attempts = 0
    window.open = () => {
      window.attempts++
      return null
    }
  })
  const before = await state(p)
  await start(p, 'scope')
  await outside(p)
  await p.keyboard.press('Escape')
  await p.mouse.up()
  await expect(p.locator('.dx-guide')).toBeHidden()
  await start(p, 'scope')
  await outside(p)
  await p.mouse.move(301, 20)
  await p.mouse.up()
  expect(await p.evaluate(() => window.attempts)).toBe(0)
  await start(p, 'scope')
  await outside(p)
  await p.mouse.up()
  await expect(p.locator('.dx-toast')).toContainText('blocked')
  await expect(panel(p, 'scope')).toBeVisible()
  expect(await state(p)).toEqual(before)
  expect(await p.evaluate(() => window.attempts)).toBe(1)
  await start(p, 'scope')
  await outside(p)
  const target = await panel(p, 'library').boundingBox()
  await p.mouse.move(target.x + target.width / 2, target.y + target.height / 2)
  await expect(p.locator('.dx-guide')).toBeHidden()
  await expect(p.locator('.dx-target')).toHaveText('Stack as tab')
  await p.mouse.up()
  await expect(group(p, 'scope').locator('.dx-tab')).toHaveCount(2)
  expect(await p.evaluate(() => window.attempts)).toBe(1)
})

test('a floating title can tear off, but resizing across a window edge cannot', async ({
  lab: p,
  browserName,
}) => {
  test.skip(browserName === 'firefox', 'Firefox automation does not send releases past the viewport')
  await menu(p, 'scope')
  await option(p, 'Float panel').click()
  const corner = await p.locator('.dx-corner').boundingBox()
  await p.mouse.move(corner.x + 5, corner.y + 5)
  await p.mouse.down()
  await p.mouse.move(1550, 950)
  await p.mouse.up()
  await expect(group(p, 'scope')).toHaveAttribute('data-floating', 'true')
  expect((await state(p)).windows).toHaveLength(1)
  await start(p, 'scope', 'title')
  await outside(p)
  const opened = p.waitForEvent('popup')
  await p.mouse.up()
  const a = await opened
  await expect(panel(a, 'scope')).toBeVisible()
  await expect(group(a, 'scope')).toHaveAttribute('data-floating', 'false')
  await btn(p, 'Undo layout').click()
  await expect(group(p, 'scope')).toHaveAttribute('data-floating', 'true')
})

test('tear-off permission survives reload independently from manual extraction and transfer', async ({
  lab: p,
}) => {
  await btn(p, 'Panel permissions').click()
  const setting = p.getByRole('switch', { name: 'Drag outside to open a window' })
  await setting.uncheck()
  await btn(p, 'Done').click()
  await p.reload()
  await btn(p, 'Panel permissions').click()
  await expect(setting).not.toBeChecked()
  await expect(p.getByRole('switch', { name: 'Move between windows' })).toBeChecked()
  await btn(p, 'Restore defaults').click()
  await expect(setting).toBeChecked()
  await p.getByRole('switch', { name: 'Move between windows' }).uncheck()
  await expect(setting).toBeDisabled()
  await p.getByRole('switch', { name: 'Move between windows' }).check()
  await setting.uncheck()
  await btn(p, 'Done').click()
  await child(p, 'scope')
  expect((await state(p)).windows).toHaveLength(2)
})

// The headless browser puts popups on top of each other. Supply only the
// desktop origins, keeping the real captured pointer, documents and popups.
async function at(page, x, y) {
  await page.evaluate(
    ([x, y]) => {
      Object.defineProperties(window, {
        screenX: { value: x, configurable: true },
        screenY: { value: y, configurable: true },
        outerWidth: { get: () => innerWidth, configurable: true },
        outerHeight: { get: () => innerHeight, configurable: true },
      })
    },
    [x, y],
  )
}
async function cross(a, id, b, other, handle) {
  const pos = await panel(b, other).boundingBox()
  const [dx, dy] = await b.evaluate(() => [screenX, screenY])
  const [x, y] = await a.evaluate(() => [screenX, screenY])
  await start(a, id, handle)
  await a.mouse.move(dx - x + pos.x + pos.width / 2, dy - y + pos.y + pos.height / 2)
  await expect(b.locator('.dx-target')).toHaveText('Stack as tab')
  await expect(b.locator('.dx-ghost:visible')).toHaveCount(1)
  await expect(a.locator('.dx-ghost:visible')).toHaveCount(0)
  await expect(a.locator('.dx-guide')).toBeHidden()
  await a.mouse.up()
  await expect(group(b, id).locator('.dx-tab')).toHaveCount(2)
}
test('an existing window takes priority, including popup to popup on a left-hand display', async ({
  lab: p,
  browserName,
}) => {
  test.skip(browserName === 'firefox', 'Firefox automation does not send releases past the viewport')
  await tab(p, 'notes').click()
  await p.locator('textarea').fill('keep this edit across displays')
  const a = await child(p, 'scope'),
    b = await child(p, 'controls')
  await at(p, 0, 0)
  await at(a, 1500, 100)
  await at(b, -1100, 100)
  await cross(p, 'notes', a, 'scope', 'title')
  await cross(a, 'notes', b, 'controls', 'tab')
  await cross(b, 'notes', p, 'library', 'title')
  await expect(p.locator('textarea')).toHaveValue('keep this edit across displays')
  expect(p.context().pages()).toHaveLength(3)
  expect((await state(p)).windows).toHaveLength(3)
})

// A real press arms capture. Send the final sample separately so an engine
// that coalesced every outside move still has to resolve the point on release.
test('a direct release uses its own screen point and discards a stale or cancelled drag', async ({
  lab: p,
}) => {
  await p.evaluate(() => {
    document.addEventListener(
      'pointerdown',
      (e) => {
        window.press = { pointerId: e.pointerId, x: e.screenX - e.clientX, y: e.screenY - e.clientY }
      },
      true,
    )
    window.attempts = []
    window.open = (_url, _target, features) => {
      window.attempts.push(features)
      return null
    }
  })
  async function send(type) {
    await p.locator('.dx-surface').evaluate((el, type) => {
      const { pointerId, x, y } = window.press
      el.dispatchEvent(
        new PointerEvent(type, {
          pointerId,
          isPrimary: true,
          pointerType: 'mouse',
          bubbles: true,
          buttons: type === 'pointermove' ? 1 : 0,
          clientX: -820,
          clientY: 325,
          screenX: x - 820,
          screenY: y + 325,
        }),
      )
    }, type)
  }
  await start(p, 'scope')
  await send('pointermove')
  await expect(p.locator('.dx-guide')).toBeVisible()
  await send('pointercancel')
  await send('pointerup')
  await p.mouse.up()
  await expect(p.locator('.dx-guide')).toBeHidden()
  await start(p, 'scope')
  await send('pointermove')
  await expect(p.locator('.dx-guide')).toBeVisible()
  await btn(p, 'Grid').evaluate((el) => el.click())
  await send('pointerup')
  await p.mouse.up()
  expect(await p.evaluate(() => window.attempts)).toHaveLength(0)
  await start(p, 'scope')
  await send('pointerup')
  await p.mouse.up()
  const attempts = await p.evaluate(() => window.attempts)
  expect(attempts).toHaveLength(1)
  expect(attempts[0]).toContain('left=-')
  await expect(p.locator('.dx-toast')).toContainText('blocked')
  await expect(panel(p, 'scope')).toBeVisible()
})

test('dragging a tab out of a detached window opens its own host and keeps the remaining tab', async ({
  lab: p,
  browserName,
}) => {
  test.skip(browserName === 'firefox', 'Firefox automation does not send releases past the viewport')
  await tab(p, 'notes').click()
  await p.locator('textarea').fill('Outbound from a satellite')
  const a = await child(p, 'scope')
  await at(p, 0, 0)
  await at(a, 1500, 100)
  await cross(p, 'notes', a, 'scope', 'tab')
  await start(a, 'notes')
  await a.mouse.move(1300, 360)
  await expect(a.locator('.dx-guide')).toBeVisible()
  const popup = a.waitForEvent('popup')
  await a.mouse.up()
  const b = await popup
  await expect(b.locator('textarea')).toHaveValue('Outbound from a satellite')
  await expect(panel(a, 'scope')).toBeVisible()
  await expect(tab(a, 'notes')).toHaveCount(0)
  await btn(p, 'Gather windows').click()
  await expect(p.locator('textarea')).toHaveValue('Outbound from a satellite')
  await expect.poll(() => a.isClosed() && b.isClosed()).toBe(true)
})

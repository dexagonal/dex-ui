import { test, expect, tab, panel, group, btn, menu, option, state, child } from './fixtures.mjs'

async function cross(a, id, b, to, x, y, fromTitle = false) {
  const session = await a.context().newCDPSession(a),
    remote = await b.context().newCDPSession(b)
  await session.send('Input.setInterceptDrags', { enabled: true })
  await a.bringToFront()
  const source = await (fromTitle ? group(a, id).locator('.dx-title-space') : tab(a, id)).boundingBox(),
    target = await panel(b, to).boundingBox()
  const payload = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Browser did not start dragging')), 2600)
    session.once('Input.dragIntercepted', (e) => {
      clearTimeout(timer)
      resolve(e.data)
    })
  })
  const mouse = (type, x, y) =>
    session.send('Input.dispatchMouseEvent', {
      type,
      x: source.x + x,
      y: source.y + y,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1,
    })
  if (fromTitle) {
    source.x += source.width * 0.53
    expect(
      await a.evaluate(({ x, y }) => document.elementFromPoint(x + 10, y + 12).className, source),
    ).toBe('dx-title-space')
  }
  await mouse('mouseMoved', 10, 12)
  await mouse('mousePressed', 10, 12)
  await mouse('mouseMoved', 27, 28)
  await mouse('mouseMoved', 42, 51)
  const data = await payload
  expect(data.items).toHaveLength(1)
  expect(data.items[0].mimeType).toBe('application/x-dex-panel')
  expect(data.items[0].data).not.toContain('unsent note')
  for (const type of ['dragEnter', 'dragOver', 'drop']) {
    if (type === 'drop') {
      await expect(b.locator('.dx-target')).toBeVisible()
      await expect(b.locator('.dx-ghost:visible')).toHaveCount(1)
      await expect(a.locator('.dx-ghost:visible')).toHaveCount(0)
    }
    await remote.send('Input.dispatchDragEvent', {
      type,
      x: target.x + x * target.width,
      y: target.y + y * target.height,
      data,
    })
  }
  if (!a.isClosed()) await a.mouse.up().catch(() => {})
  if (!a.isClosed()) await session.detach()
  if (!b.isClosed()) await remote.detach()
}
test('a pop-out stays within its viewport while styles are unavailable', async ({ lab: p }) => {
  const win = await child(p, 'scope')
  const root = win.locator('.dx-satellite')
  await expect(root).toHaveCSS('position', 'relative')
  const samples = await root.evaluate(async (root) => {
    // Reproduce the gap before the popup's copied stylesheets apply, even on a warm cache.
    const styles = [...document.styleSheets].filter((sheet) => !sheet.disabled)
    const heights = []
    try {
      for (const sheet of styles) sheet.disabled = true
      for (let frame = 0; frame < 5; frame++) {
        await new Promise(requestAnimationFrame)
        heights.push(root.clientHeight)
      }
    } finally {
      for (const sheet of styles) sheet.disabled = false
    }
    return { heights, viewport: innerHeight }
  })
  for (const height of samples.heights) {
    expect(height).toBeGreaterThan(0)
    expect(height).toBeLessThanOrEqual(samples.viewport)
  }
  await expect.poll(() => root.evaluate((el) => innerHeight - el.clientHeight)).toBe(20)
  await win.close()
})

test('a detached panel tracks its own window through successive resizes', async ({ lab: p }) => {
  const win = await child(p, 'scope')
  for (const [width, height] of [
    [810, 720],
    [980, 854],
    [825, 625],
  ]) {
    await win.setViewportSize({ width, height })
    await expect
      .poll(() =>
        win.evaluate(() => {
          const root = document.querySelector('.dx-satellite')
          const frame = root.querySelector('.dx-group')
          return [root.clientWidth, root.clientHeight, frame.offsetWidth, frame.offsetHeight]
        }),
      )
      .toEqual([width - 20, height - 20, width - 20, height - 20])
  }
  await win.close()
})

test('real pop-outs share state, combine, move by menu and recover a draft when closed', async ({
  lab: p,
}) => {
  await tab(p, 'notes').click()
  await p.locator('textarea').fill('unsent note')
  const a = await child(p, 'notes')
  await expect(a.locator('textarea')).toHaveValue('unsent note')
  await a.locator('textarea').fill('unsent note, edited in pop-out')
  const b = await child(p, 'scope')
  await p.getByText('Glass bell').click()
  await expect(b.locator('h1')).toHaveText('Glass bell')
  await menu(a, 'notes')
  // Firefox can finish closing the emptied source before click() acknowledges the event.
  await option(a, 'Move to window · Window 3')
    .click()
    .catch((error) => {
      if (!a.isClosed()) throw error
    })
  await expect.poll(() => a.isClosed()).toBe(true)
  await expect(b.locator('textarea')).toHaveValue('unsent note, edited in pop-out')
  await expect(group(b, 'notes').locator('.dx-tab')).toHaveCount(2)
  await btn(p, 'Switch theme').click()
  await expect(b.locator('.dx-surface')).toHaveAttribute('data-dex-theme', 'dark')
  await b.close()
  await expect(p.locator('.dx-tab')).toHaveCount(5)
  await expect(p.locator('textarea')).toHaveValue('unsent note, edited in pop-out')
  expect((await state(p)).windows).toHaveLength(1)
})
test('native drag from main to a second window, between two pop-outs, then back', async ({
  lab: p,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'CDP exposes the native drag payload in Chromium')
  await tab(p, 'notes').click()
  await btn(p, 'Panel permissions').click()
  await p.getByRole('switch', { name: 'Drag outside to open a window' }).uncheck()
  await btn(p, 'Done').click()
  await tab(p, 'notes').click()
  await p.locator('textarea').fill('unsent note')
  const a = await child(p, 'scope'),
    b = await child(p, 'controls')
  await cross(p, 'notes', a, 'scope', 0.43, 0.88)
  await expect(a.locator('.dx-group')).toHaveCount(2)
  await expect(a.locator('textarea')).toHaveValue('unsent note')
  await cross(a, 'notes', b, 'controls', 0.5, 0.5, true)
  await expect(group(b, 'notes').locator('.dx-tab')).toHaveCount(2)
  await cross(b, 'notes', p, 'library', 0.5, 0.5)
  await expect(p.locator('textarea')).toHaveValue('unsent note')
  await btn(p, 'Gather windows').click()
  await expect.poll(() => a.isClosed() && b.isClosed()).toBe(true)
  await expect(p.locator('.dx-tab')).toHaveCount(5)
})
test('history creates a window only when allowed, and a refresh reclaims every panel', async ({
  lab: p,
}) => {
  const w = await child(p, 'scope')
  await btn(p, 'Undo layout').click()
  await expect.poll(() => w.isClosed()).toBe(true)
  await p.evaluate(() => {
    window.realOpen = window.open
    window.open = () => null
  })
  await btn(p, 'Redo layout').click()
  await expect(p.locator('.dx-toast')).toContainText('blocked')
  await expect(panel(p, 'scope')).toBeVisible()
  await p.evaluate(() => {
    window.open = window.realOpen
  })
  const popup = p.waitForEvent('popup')
  await btn(p, 'Redo layout').click()
  const childWindow = await popup
  await expect(panel(childWindow, 'scope')).toBeVisible()
  await p.reload()
  await expect(p.locator('.dx-tab')).toHaveCount(5)
  await expect.poll(() => childWindow.isClosed()).toBe(true)
})

test('caching the main page reclaims the original live editor before its popup closes', async ({
  lab: p,
}) => {
  await tab(p, 'notes').click()
  await p.locator('textarea').fill('keep this mounted')
  await p.evaluate(() => {
    window.savedEditor = document.querySelector('textarea')
  })
  const popup = await child(p, 'notes')
  await popup.locator('textarea').fill('changed in satellite')
  await p.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  await expect.poll(() => popup.isClosed()).toBe(true)
  await expect(p.locator('textarea')).toHaveValue('changed in satellite')
  expect(await p.evaluate(() => window.savedEditor === document.querySelector('textarea'))).toBe(true)
  expect((await state(p)).windows).toHaveLength(1)
})

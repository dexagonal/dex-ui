import { test, expect, tab, panel, group, btn, menu, option, state, drag, shift } from './fixtures.mjs'

test('a signal edits the live graph, presets, note and saved theme', async ({ lab: p }) => {
  await p.getByText('Copper wire').click()
  await expect(p.locator('.lab-pitch')).toHaveText('440 Hz')
  await p.locator('[aria-label=Frequency]').press('ArrowRight')
  await expect(p.locator('.lab-pitch')).toHaveText('445 Hz')
  await expect(p.locator('.lab-bar').first().locator('small')).toHaveText('445 Hz')
  await btn(p, 'Save preset').click()
  await p.getByPlaceholder('Preset name').fill('Evening')
  await btn(p, 'Save').click()
  await expect(p.locator('h1')).toHaveText('Evening')
  await tab(p, 'notes').click()
  await p.locator('textarea').fill('unsent note')
  await btn(p, 'Switch theme').click()
  await p.reload()
  await expect(p.locator('.dx-surface')).toHaveAttribute('data-dex-theme', 'dark')
  await expect(p.locator('textarea')).toHaveValue('unsent note')
  await expect(p.locator('h1')).toHaveText('Evening')
  await btn(p, 'Remove preset Evening').click()
  await expect(p.locator('h1')).toHaveText('Custom')
})

test('drag offers live feedback, inserts tabs, docks at an edge and supports undo', async ({
  lab: p,
}) => {
  await btn(p, 'Panel permissions').click()
  await p.getByRole('switch', { name: 'Drag outside to open a window' }).uncheck()
  await btn(p, 'Done').click()
  await p.evaluate(() => {
    const setImage = DataTransfer.prototype.setDragImage
    DataTransfer.prototype.setDragImage = function (image, x, y) {
      window.dragImage =
        image instanceof HTMLCanvasElement
          ? [image.width, image.height, image.getContext('2d').getImageData(0, 0, 1, 1).data[3]]
          : 'duplicate'
      return setImage.call(this, image, x, y)
    }
  })
  await drag(p, tab(p, 'scope'), panel(p, 'library'))
  expect(await p.evaluate(() => window.dragImage)).toEqual([1, 1, 0])
  await expect(p.locator('.dx-ghost:visible')).toHaveCount(1)
  await expect(p.locator('.dx-ghost')).toHaveText('Scope')
  await expect(p.locator('.dx-target')).toHaveText('Stack as tab')
  await expect(tab(p, 'scope')).toHaveClass(/dx-source/)
  await p.mouse.up()
  await expect(group(p, 'scope').locator('.dx-tab')).toHaveCount(2)
  await drag(p, tab(p, 'scope'), tab(p, 'library'), 0.2)
  await expect(p.locator('.dx-target')).toHaveAttribute('data-line', 'true')
  await p.mouse.up()
  await expect(group(p, 'scope').locator('.dx-tab').first()).toHaveText('Scope')
  await drag(p, tab(p, 'scope'), panel(p, 'controls'), 0.1)
  await expect(p.locator('.dx-target')).toHaveText('Split left')
  await p.mouse.up()
  await expect(p.locator('.dx-group')).toHaveCount(4)
  await btn(p, 'Undo layout').click()
  await expect(p.locator('.dx-group')).toHaveCount(3)
  await btn(p, 'Redo layout').click()
  await expect(p.locator('.dx-group')).toHaveCount(4)
})

test('linked separators move together, pointer cancellation restores state and arrows resize', async ({
  lab: p,
}) => {
  await btn(p, 'Grid').click()
  const a = p.locator('[data-path="0"]'),
    b = p.locator('[data-path="1"]')
  const previous = await state(p)
  await shift(p, a, 85, 0, false)
  await expect(a).toBeVisible()
  await p.keyboard.press('Escape')
  await p.mouse.up()
  expect(await state(p)).toEqual(previous)
  await shift(p, a, 95, 0)
  expect((await a.boundingBox()).x).toEqual((await b.boundingBox()).x)
  expect((await state(p)).windows[0].root.first.ratio).toBeGreaterThan(0.54)
  await a.press('ArrowLeft')
  await expect(a).toBeFocused()
  await a.press('Enter')
  await expect(a).toHaveAttribute('aria-valuenow', '50')
  await btn(p, 'Undo layout').click()
  await expect(a).not.toHaveAttribute('aria-valuenow', '50')
})

test('keyboard move, focus mode, floating frame grip, resize and dock', async ({ lab: p }) => {
  await tab(p, 'scope').focus()
  await p.keyboard.press('Alt+Shift+KeyM')
  await expect(p.locator('.dx-guide')).toContainText('Library')
  await p.keyboard.press('Tab')
  await p.keyboard.press('ArrowDown')
  await expect(p.locator('.dx-target')).toHaveText('Split below')
  await p.keyboard.press('Enter')
  await expect(tab(p, 'scope')).toBeFocused()
  await group(p, 'scope').locator('[data-action=maximize]').click()
  await expect(p.locator('.dx-group')).toHaveCount(1)
  await p.keyboard.press('Escape')
  await expect(p.locator('.dx-group')).toHaveCount(4)
  await menu(p, 'scope')
  await option(p, 'Float panel').click()
  const float = group(p, 'scope')
  await expect(float).toHaveAttribute('data-floating', 'true')
  const initial = await float.boundingBox()
  await shift(p, float.locator('.dx-grip'), 56, 76)
  const moved = await float.boundingBox()
  expect(moved.x).toBeGreaterThan(initial.x + 30)
  expect(moved.y).toBeGreaterThan(initial.y + 50)
  await shift(p, p.locator('.dx-corner'), 42, 30)
  expect((await float.boundingBox()).width).toBeGreaterThan(moved.width + 25)
  await menu(p, 'scope')
  await option(p, 'Dock panel').click()
  await expect(float).toHaveAttribute('data-floating', 'false')
})

test('remapping detects conflicts and persists across a reload on Windows', async ({ lab: p }) => {
  await p.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'Win32' }))
  await p.reload()
  await btn(p, 'Keyboard shortcuts').click()
  const key = p.locator('[data-key=move]')
  await key.click()
  await p.keyboard.press('Alt+Shift+KeyF')
  await expect(p.locator('.dx-warning')).toContainText('Another action')
  await p.keyboard.press('Control+Shift+KeyJ')
  await expect(key).toHaveText('Control + Shift + J')
  await p.keyboard.press('Escape')
  await p.reload()
  await tab(p, 'scope').focus()
  await p.keyboard.press('Control+Shift+KeyJ')
  await expect(p.locator('.dx-guide')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(p.locator('.dx-guide')).toBeHidden()
  await p.keyboard.press('Alt+Shift+KeyK')
  await btn(p, 'Restore defaults').click()
  await expect(key).toHaveText('Alt + Shift + M')
})

test('runtime policy stops transfer, pointer move and resizing but keeps menu moves', async ({
  lab: p,
}) => {
  await btn(p, 'Panel permissions').click()
  for (const name of ['Drag with a pointer', 'Move between windows', 'Resize'])
    await p.getByRole('switch', { name, exact: true }).click()
  await btn(p, 'Done').click()
  await expect(tab(p, 'scope')).not.toHaveAttribute('draggable', 'true')
  await expect(group(p, 'scope').locator('[data-action=extract]')).toHaveCount(0)
  await expect(p.locator('[data-path=""]')).toHaveAttribute('aria-disabled', 'true')
  await tab(p, 'scope').focus()
  await p.keyboard.press('Alt+Shift+KeyW')
  await expect(p.locator('.dx-toast')).toContainText('stays in')
  await menu(p, 'scope')
  await option(p, 'Move panel…').click()
  await btn(p, 'Stack as tab').click()
  await expect(group(p, 'scope').locator('.dx-tab')).toHaveCount(2)
  await btn(p, 'Reset layout').click()
  await expect(p.locator('.dx-toast')).toContainText('resizing disabled')
  await p.reload()
  await expect(tab(p, 'scope')).not.toHaveAttribute('draggable', 'true')
})

test('when the browser blocks a popup the source and focus survive', async ({ lab: p }) => {
  await p.evaluate(() => {
    window.open = () => null
  })
  await group(p, 'scope').locator('[data-action=extract]').click()
  await expect(p.locator('.dx-toast')).toContainText('blocked')
  await expect(p.locator('.dx-group')).toHaveCount(4)
  await expect(panel(p, 'scope')).toBeVisible()
})

test('the empty title bar moves only its active tab, a float moves by title, buttons stay clickable', async ({
  lab: p,
}) => {
  await tab(p, 'notes').click()
  const header = group(p, 'notes').locator('.dx-header')
  const box = await header.boundingBox()
  const x = box.x + box.width * 0.64,
    y = box.y + box.height * 0.5
  expect(await p.evaluate(({ x, y }) => document.elementFromPoint(x, y).className, { x, y })).toBe(
    'dx-title-space',
  )
  const to = await panel(p, 'library').boundingBox()
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 20 })
  await expect(p.locator('.dx-ghost:visible')).toHaveText('Notes')
  await p.mouse.up()
  await expect(group(p, 'notes').locator('.dx-tab')).toHaveCount(2)
  await expect(panel(p, 'spectrum')).toBeVisible()
  await menu(p, 'scope')
  await option(p, 'Float panel').click()
  const float = group(p, 'scope'),
    before = await float.boundingBox()
  await shift(p, float.locator('.dx-title-space'), 55, 35)
  expect((await float.boundingBox()).x).toBeGreaterThan(before.x + 30)
  await menu(p, 'scope')
  await option(p, 'Dock panel').click()
  await expect(float).toHaveAttribute('data-floating', 'false')
})

test('an independent row snaps to its neighbour without linking the two', async ({ lab: p }) => {
  await btn(p, 'Grid').click()
  const layout = await state(p)
  const { first, second } = layout.windows[0].root
  delete first.link
  delete second.link
  first.ratio = 0.43
  second.ratio = 0.68
  await p.evaluate((doc) => localStorage.setItem('dex.signal.v1.layout', JSON.stringify(doc)), layout)
  await p.reload()
  const a = p.locator('[data-path="0"]')
  const b = p.locator('[data-path="1"]')
  const x = (await a.boundingBox()).x
  await shift(p, b, x - (await b.boundingBox()).x + 3, 0)
  expect((await b.boundingBox()).x).toEqual(x)
  await shift(p, b, 50, 0)
  expect((await b.boundingBox()).x).toBeGreaterThan(x + 35)
  expect((await a.boundingBox()).x).toEqual(x)
})

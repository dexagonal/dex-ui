import { test, expect, tab, panel, group, menu, option, state, child, btn } from './fixtures.mjs'

const toggle = 'Alt+Shift+KeyH'
const rail = (p) => p.locator('.dx-group[data-collapsed]')
const separator = (p, path) => p.locator('.dx-divider[data-path="' + path + '"]')

test.describe('tablet dock', () => {
  test.use({ hasTouch: true, viewport: { width: 1024, height: 740 } })

  test('the collapsed preset exposes both strips, custom React tabs and touch dividers', async ({
    lab: p,
  }) => {
    await btn(p, 'Collapsed').tap()
    await btn(p, 'Use Aurora panels').tap()
    await expect(rail(p)).toHaveCount(2)
    const side = group(p, 'controls')
    const bottom = group(p, 'spectrum')
    expect((await bottom.locator('.dx-header').boundingBox()).height).toBeLessThanOrEqual(
      (await bottom.boundingBox()).height,
    )
    await expect(side.locator('.lab-status')).toBeVisible()
    await expect(tab(p, 'controls').locator('svg')).toBeVisible()
    expect((await tab(p, 'controls').boundingBox()).width).toBeGreaterThanOrEqual(40)
    await tab(p, 'library').tap()
    await expect(panel(p, 'library')).toBeVisible()
    await expect(tab(p, 'library')).toBeFocused()
    await tab(p, 'notes').tap()
    await expect(panel(p, 'notes')).toBeVisible()
    for (const [path, axis] of [
      ['', 'x'],
      ['0', 'y'],
    ]) {
      const box = await separator(p, path).boundingBox()
      const tap = () => p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
      await tap()
      await tap()
      await expect(p.locator('.dx-group[data-collapsed="' + axis + '"]')).toHaveCount(1)
    }
    await expect(rail(p)).toHaveCount(2)
    await p.setViewportSize({ width: 390, height: 844 })
    await expect(p.locator('.dx-switcher')).toBeVisible()
    await expect(rail(p)).toHaveCount(0)
    await p.setViewportSize({ width: 1024, height: 740 })
    await expect(rail(p)).toHaveCount(2)
  })
})

test('a long side strip reveals the selected tab without scrolling the page', async ({ lab: p }) => {
  for (let i = 0; i < 10; i++)
    await tab(p, 'controls' + (i ? '.' + (i + 1) : '')).press('Alt+Shift+KeyC')
  const last = tab(p, 'controls.11')
  await last.press(toggle)
  const list = rail(p).getByRole('tablist')
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  const visible = await list.boundingBox()
  const selected = await last.boundingBox()
  expect(selected.y + selected.height).toBeLessThanOrEqual(visible.y + visible.height + 1)
  await expect(last).toBeFocused()
  await list.evaluate((el) => (el.scrollTop = 0))
  await tab(p, 'controls').click()
  await expect(panel(p, 'controls')).toBeVisible()
  expect(await p.evaluate(() => scrollY)).toBe(0)
})

test('a divider between two nested splits keeps its equalize action', async ({ lab: p }) => {
  await btn(p, 'Grid').click()
  const root = separator(p, '')
  await root.press('ArrowDown')
  await expect(root).not.toHaveAttribute('aria-valuenow', '50')
  await root.dblclick()
  await expect(root).toHaveAttribute('aria-valuenow', '50')
  await expect(rail(p)).toHaveCount(0)
})

test('collapsing a row hides the live editor and restores its height, selection and keyboard focus', async ({
  lab: p,
}) => {
  await tab(p, 'notes').click()
  const editor = panel(p, 'notes').locator('textarea')
  await editor.fill('Keep this draft')
  await editor.evaluate((el) => {
    window.editor = el
  })
  const original = await group(p, 'notes').boundingBox()
  const above = await group(p, 'scope').boundingBox()
  await menu(p, 'notes')
  await option(p, 'Collapse group').click()
  await expect(rail(p)).toHaveAttribute('data-collapsed', 'y')
  await expect(rail(p).getByRole('tab')).toHaveCount(2)
  await expect(editor).toBeHidden()
  await expect(tab(p, 'notes')).toBeFocused()
  expect((await rail(p).boundingBox()).height).toBe(44)
  expect((await group(p, 'scope').boundingBox()).height).toBe(above.height + original.height - 44)
  await p.keyboard.press('Alt+Shift+KeyZ')
  await expect(editor).toBeVisible()
  await p.keyboard.press('Alt+Shift+KeyY')
  await expect(editor).toBeHidden()
  await rail(p).getByRole('button', { name: 'Expand group' }).click()
  await expect(tab(p, 'notes')).toBeFocused()
  expect((await group(p, 'notes').boundingBox()).height).toBe(original.height)
  expect(await editor.evaluate((el) => el === window.editor)).toBe(true)
  await expect(editor).toHaveValue('Keep this draft')
  await tab(p, 'notes').press(toggle)
  await tab(p, 'spectrum').click()
  await expect(panel(p, 'spectrum')).toBeVisible()
  await expect(tab(p, 'spectrum')).toBeFocused()
  await expect(rail(p)).toHaveCount(0)
  await p.keyboard.press('Alt+Shift+KeyZ')
  await expect(rail(p)).toHaveAttribute('data-group', 'notes')
})

test('a vertical strip persists, remains reachable after narrowing and expands the chosen tab', async ({
  lab: p,
}) => {
  await tab(p, 'controls').press('Alt+Shift+KeyC')
  await tab(p, 'controls.2').press(toggle)
  const layout = await state(p)
  expect(layout.windows[0].root.second.collapsed).toBe('second')
  await p.reload()
  await expect(rail(p)).toHaveAttribute('data-collapsed', 'x')
  await expect(rail(p).getByRole('tablist')).toHaveAttribute('aria-orientation', 'vertical')
  expect((await rail(p).boundingBox()).width).toBe(44)
  expect((await tab(p, 'controls.2').boundingBox()).y).toBeGreaterThan(
    (await tab(p, 'controls').boundingBox()).y,
  )
  await p.setViewportSize({ width: 390, height: 844 })
  await expect(p.locator('.dx-switcher')).toBeVisible()
  await expect(rail(p)).toHaveCount(0)
  await expect(panel(p, 'controls.2')).toBeVisible()
  await p.setViewportSize({ width: 1120, height: 768 })
  await expect(rail(p)).toHaveAttribute('data-group', 'controls.2')
  await tab(p, 'controls.2').press('ArrowUp')
  await expect(tab(p, 'controls')).toBeFocused()
  await expect(panel(p, 'controls')).toBeVisible()
  expect((await state(p)).windows[0].root.second.ratio).toBe(layout.windows[0].root.second.ratio)
})

test('double-click toggles either divider axis and Shift-double-click still equalizes', async ({
  lab: p,
}) => {
  for (const [path, id, axis] of [
    ['1', 'controls', 'x'],
    ['10', 'spectrum', 'y'],
    ['', 'library', 'x'],
  ]) {
    const d = separator(p, path)
    await d.dblclick()
    await expect(group(p, id)).toHaveAttribute('data-collapsed', axis)
    await d.dblclick()
    await expect(panel(p, id)).toBeVisible()
    await expect(rail(p)).toHaveCount(0)
    await d.dblclick({ modifiers: ['Shift'] })
    await expect(d).toHaveAttribute('aria-valuenow', '50')
    await expect(rail(p)).toHaveCount(0)
  }
})

test('detached windows keep their own groups, keyboard target and expansion', async ({ lab: p }) => {
  const pop = await child(p, 'scope')
  await tab(pop, 'scope').press('Alt+Shift+KeyL')
  await tab(pop, 'scope.2').press(toggle)
  await expect(rail(pop)).toHaveAttribute('data-group', 'scope.2')
  await expect(rail(p)).toHaveCount(0)
  await pop.keyboard.press(toggle)
  await expect(panel(pop, 'scope.2')).toBeVisible()
  await expect(tab(pop, 'scope.2')).toBeFocused()
  await pop.close()
})

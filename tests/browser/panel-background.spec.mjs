import { test, expect, btn, group, shift, tab } from './fixtures.mjs'

// Isolate the shared layer so a deliberately soft outer glow cannot be mistaken
// for a leak. Sample the painted result, not just a serialized CSS path.
async function sample(p, points) {
  const png = await p.screenshot({
    scale: 'css',
    style: `.dx-surface { background: black !important }
      .dx-surface > :not(.dx-backdrop), .dx-backdrop > * { visibility: hidden !important }
      .dx-backdrop { background: magenta !important; z-index: 1 !important }`,
  })
  return p.evaluate(
    async ({ pixels, points }) => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + pixels
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      return points.map(([x, y]) => ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data[0] > 128)
    },
    { pixels: png.toString('base64'), points },
  )
}

// ResizeObserver relays a viewport or sidebar change to the projection on
// the next frame. Wait for the rightmost panel to match the new workspace.
async function waitForDock(p) {
  await p.waitForFunction(() => {
    const root = document.querySelector('.dx-surface')?.getBoundingClientRect()
    const panel = document.querySelector('.dx-group[data-group="controls"]')?.getBoundingClientRect()
    return root && panel && Math.abs(root.right - panel.right) < 1
  })
}

async function checkCorners(p) {
  await waitForDock(p)
  const left = await group(p, 'library').boundingBox()
  const main = await group(p, 'scope').boundingBox()
  const right = await group(p, 'controls').boundingBox()
  expect(
    await sample(p, [
      [left.x + 2, left.y + 2],
      [left.x + 15, left.y + 15],
      [left.x + 2, left.y + left.height - 3],
      [main.x + main.width - 3, main.y + 2],
      [main.x + main.width - 16, main.y + 16],
      [main.x + 2, main.y + main.height - 3],
      [right.x + 1, right.y + 1],
      [right.x + 12, right.y + 12],
      [(left.x + left.width + main.x) / 2, main.y + 40],
      [main.x + 40, main.y + main.height + 5],
    ]),
  ).toEqual([false, true, false, false, true, false, false, true, false, false])
}

test('Aurora follows round, cut and continuous corners through a live resize', async ({ lab: p }) => {
  await btn(p, 'Use Aurora panels').click()
  await expect(p.locator('.dx-surface')).toHaveCSS('overflow', 'visible')
  await checkCorners(p)
  const original = (await group(p, 'library').boundingBox()).width
  await shift(p, p.locator('.dx-divider[data-path=""]'), 62, 0, false)
  await expect
    .poll(async () => (await group(p, 'library').boundingBox()).width)
    .toBeGreaterThan(original + 10)
  await checkCorners(p)
  await p.mouse.up()
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.setViewportSize({ width: 1050, height: 768 })
  await expect(p.locator('.dx-surface')).toHaveAttribute('data-motion', 'false')
  await checkCorners(p)
})

test('the Dusk gradient follows notches and a dismissed preview leaves no halo', async ({ lab: p }) => {
  await btn(p, 'Collapsed').click()
  await btn(p, 'Use Aurora panels').click()
  await p.locator('.lab-strips').getByLabel('On click').selectOption('overlay')
  const lights = p.locator('.dx-halo')
  const before = await lights.count()
  expect(before).toBeGreaterThan(0)
  for (let i = 0; i < 2; i++) {
    await tab(p, 'notes').click()
    await expect(lights).toHaveCount(before + 1)
    await p.keyboard.press('Escape')
    await expect(lights).toHaveCount(before)
  }
  await btn(p, 'Panel appearance').click()
  const editor = p.locator('.lab-editor')
  await editor.getByLabel('Edit panel').selectOption('scope')
  await editor.getByRole('combobox', { name: 'Background', exact: true }).selectOption('dusk')
  await btn(editor, 'Frame').click()
  await editor.getByRole('combobox', { name: 'Shape', exact: true }).selectOption('polygon')
  await btn(editor, 'Close').click()
  await expect(group(p, 'scope')).toHaveAttribute('data-shape', 'polygon')
  await waitForDock(p)
  const { x, y, width, height } = await group(p, 'scope').boundingBox()
  expect(
    await sample(p, [
      [x + width - 4, y + 2],
      [x + width - 4, y + height / 2],
      [x + 4, y + height - 3],
      [x + 4, y + height + 5],
    ]),
  ).toEqual([false, true, false, false])
})

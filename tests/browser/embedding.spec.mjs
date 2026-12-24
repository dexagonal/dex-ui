import { buildSync } from 'esbuild'
import { test, expect, tab, panel, drag, sampleBackdrop } from './fixtures.mjs'

// Exercise the public DOM adapter with valid consumer IDs and application markup.
const bundle = buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents:
      "export { PanelStore, stack, split, workspace } from '@dexagonal/panels'\n" +
      "export { PanelWorkspace } from '@dexagonal/panels-dom'\n" +
      "export { panelBackground, shaderBackground, videoBackground } from '@dexagonal/panels-dom/materials'",
  },
  bundle: true,
  write: false,
  globalName: 'Dex',
}).outputFiles[0].text

function mountWorkspace(parent) {
  const { PanelStore, stack, split, workspace, PanelWorkspace } = window.Dex
  const root = document.createElement('main')
  root.style.cssText = 'width:960px;height:540px'
  parent.replaceChildren(root)
  const catalog = { logs: {}, 'logs-tab': {}, Viewer: {} }
  const layout = workspace(split('x', 0.5, stack('logs-tab', 'logs'), stack('Viewer')))
  function mount(body) {
    const button = document.createElement('button')
    button.dataset.tab = 'logs'
    button.dataset.action = 'menu'
    button.textContent = 'App tab'
    button.style.cssText = 'height:100%;width:100%'
    body.append(button)
  }
  const panels = Object.fromEntries(Object.keys(catalog).map((title) => [title, { title, mount }]))
  window.workspace = new PanelWorkspace(root, new PanelStore(layout, catalog), { panels })
}

test.beforeEach(async ({ page }) => {
  await page.addStyleTag({ path: 'packages/dom/src/style.css' })
  await page.addScriptTag({ content: bundle })
  await page.locator('body').evaluate(mountWorkspace)
})

test('the panel background follows CSS lengths and a live theme change', async ({ page }) => {
  await page.addStyleTag({
    content: `
    html { font-size: 16px }
    .dx-surface[data-dex-theme=light] { --dx-radius: 2rem }
    .dx-surface[data-dex-theme=dark] { --dx-radius: 8px }
  `,
  })
  await page.evaluate(() => {
    const host = window.workspace
    host.setTheme('light')
    host.setAppearance({
      background: window.Dex.panelBackground('magenta'),
      panels: { Viewer: { tokens: { '--dx-radius': 'calc(1rem + 12px)' } } },
    })
  })
  const left = await page.locator('.dx-group[data-group="logs-tab"]').boundingBox()
  const right = await page.locator('.dx-group[data-group="Viewer"]').boundingBox()
  const corners = [left, right].flatMap(({ x, y }) => [
    [x + 5, y + 5],
    [x + 16, y + 16],
  ])
  expect(await sampleBackdrop(page, corners)).toEqual([false, true, false, true])
  await page.evaluate(() => window.workspace.setTheme('dark'))
  expect(await sampleBackdrop(page, corners)).toEqual([true, true, false, true])
})

test('DOM header separators respect thickness limits and leave tab underlines and frames intact', async ({
  page,
}) => {
  const frame = page.locator('.dx-group[data-group=Viewer]')
  const header = frame.locator('.dx-header')
  for (const [thickness, width] of [
    [-1, 0],
    [0, 0],
    [Infinity, 1],
    [99, 16],
  ]) {
    await page.evaluate(
      (thickness) =>
        window.workspace.setAppearance({
          defaults: {
            header: { height: 28, separator: { thickness } },
            border: { width: 3 },
            tabs: { style: 'underline' },
          },
        }),
      thickness,
    )
    await expect(header).toHaveCSS('border-bottom-width', width + 'px')
    expect(await header.evaluate((el) => el.clientHeight)).toBeGreaterThanOrEqual(28)
    expect((await tab(page, 'Viewer').boundingBox()).height).toBeGreaterThanOrEqual(28)
    await expect(frame).toHaveCSS('border-top-width', '3px')
    expect(
      await tab(page, 'Viewer').evaluate((button) => getComputedStyle(button, '::after').height),
    ).toBe('2px')
  }
})

test('icon-only tabs use a whole first character when the host supplies no icon', async ({ page }) => {
  await page.evaluate(() => {
    const host = window.workspace
    host.options.panels['logs-tab'].title = '👩‍💻 Code'
    host.options.panels.logs.title = 'e\u0301diter'
    host.setAppearance({ defaults: { collapse: { tabs: 'icons' } } })
    host.store.collapse('logs')
  })
  await expect(tab(page, 'logs-tab')).toHaveText('👩‍💻')
  await expect(tab(page, 'logs')).toHaveText('e\u0301')
  await expect(tab(page, 'logs')).toHaveAccessibleName('e\u0301diter')
})

test('a panel override can preview, accept keyboard input and pin without pausing its view', async ({
  page,
}) => {
  await page.evaluate(() => {
    const host = window.workspace
    host.setAppearance({
      defaults: { collapse: { click: 'none' } },
      group: (g) => (g.collapsed === 'x' ? { collapse: { tabs: 'icons' } } : {}),
      panels: { logs: { collapse: { click: 'overlay' } } },
    })
    host.store.collapse('logs')
    window.visibility = []
    host.options.onVisibility = (id, shown) => window.visibility.push([id, shown])
  })
  const rail = tab(page, 'logs-tab')
  const logs = tab(page, 'logs')
  await expect(logs).toHaveText('l')
  await expect(logs).toHaveAccessibleName('logs')
  await rail.press('Enter')
  await expect(panel(page, 'logs-tab')).toBeHidden()
  await rail.press('ArrowDown')
  await expect(logs).toBeFocused()
  await expect(panel(page, 'logs')).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(panel(page, 'logs')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(panel(page, 'logs').getByRole('button')).toBeFocused()
  await page.keyboard.press('Alt+Shift+h')
  await expect(page.locator('.dx-preview')).toHaveCount(0)
  await expect(panel(page, 'logs')).toBeVisible()
  expect(await page.evaluate(() => window.visibility)).toEqual([['logs', true]])
})

test('moving an open preview out of a pop-out leaves the panel visible in its destination', async ({
  page,
}) => {
  const popup = page.waitForEvent('popup')
  await page.evaluate(() => {
    const host = window.workspace
    host.setAppearance({ workspace: { collapse: { click: 'overlay' } } })
    host.run({ type: 'extract', id: 'logs', window: 'tools' })
    host.run({ type: 'place', id: 'logs-tab', window: 'tools', target: 'logs', zone: 'right' })
    host.store.collapse('logs')
  })
  const tools = await popup
  await tab(tools, 'logs').click()
  await expect(tools.locator('.dx-preview')).toBeVisible()
  await page.evaluate(() => {
    const host = window.workspace
    window.visibility = []
    host.options.onVisibility = (id, shown, owner) => {
      if (id === 'logs') window.visibility.push([owner, shown])
    }
    host.run({ type: 'place', id: 'logs', window: 'main', target: 'Viewer', zone: 'right' })
  })
  await expect(tools.locator('.dx-preview')).toHaveCount(0)
  await expect(panel(page, 'logs')).toBeVisible()
  await expect(panel(page, 'logs')).toHaveCSS('z-index', '1')
  expect(await page.evaluate(() => window.visibility.at(-1))).toEqual(['main', true])
})

test('clicking a hover preview lets Tab enter its content', async ({ page }) => {
  await page.evaluate(() => {
    const host = window.workspace
    host.setAppearance({
      workspace: { collapse: { click: 'overlay', hover: 'overlay', hoverDelay: 0 } },
    })
    host.store.collapse('logs')
  })
  await tab(page, 'Viewer').focus()
  await tab(page, 'logs').hover()
  await expect(page.locator('.dx-preview')).toBeVisible()
  await expect(tab(page, 'Viewer')).toBeFocused()
  await tab(page, 'logs').click()
  await expect(tab(page, 'logs')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(panel(page, 'logs')).toBeFocused()
})

test('pinning a visible preview keeps the panel continuously visible', async ({ page }) => {
  await page.evaluate(() => {
    const host = window.workspace
    host.setAppearance({ workspace: { collapse: { click: 'overlay' } } })
    host.store.collapse('logs')
    window.visibility = []
    host.options.onVisibility = (id, shown) => window.visibility.push([id, shown])
  })
  await tab(page, 'logs').click()
  await page.getByRole('button', { name: 'Pin open' }).click()
  await expect(panel(page, 'logs')).toBeVisible()
  expect(await page.evaluate(() => window.visibility)).toEqual([['logs', true]])
})

test('a narrow horizontal icon strip keeps its icon visible with generous tab padding', async ({
  page,
}) => {
  await page.evaluate(() => {
    const host = window.workspace
    const { stack, split, workspace } = window.Dex
    host.store.configure({ logs: { minWidth: 96 }, 'logs-tab': {}, Viewer: { minWidth: 96 } })
    const left = split('y', 0.6, stack('Viewer'), stack('logs'))
    host.store.dispatch({
      type: 'restore',
      layout: workspace(split('x', 0.11, left, stack('logs-tab'))),
    })
    host.options.panels.logs.icon = (doc) => doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
    host.setAppearance({ defaults: { tabs: { padding: 60 }, collapse: { tabs: 'icons' } } })
    host.store.collapse('logs')
  })
  const logs = tab(page, 'logs')
  await expect(logs.locator('svg')).toBeVisible()
  const strip = page.locator('[data-collapsed="y"]')
  expect((await strip.boundingBox()).width).toBeLessThan(128)
  expect((await logs.boundingBox()).width).toBeLessThanOrEqual(44)
})

test('panels with suffixes like -tab have independent labels and controls', async ({ page }) => {
  const ids = await page.locator('[id]').evaluateAll((nodes) => nodes.map((node) => node.id))
  expect(new Set(ids).size).toBe(ids.length)
  for (const id of ['logs', 'logs-tab']) {
    await tab(page, id).click()
    await expect(tab(page, id)).toBeFocused()
    await expect(panel(page, id)).toHaveAccessibleName(id)
    await expect(tab(page, id)).toHaveAttribute(
      'aria-controls',
      await panel(page, id).getAttribute('id'),
    )
  }
})

test('app tab attributes cannot redirect shortcuts or docking', async ({ page }) => {
  const appTab = panel(page, 'Viewer').getByRole('button')
  await appTab.press('Alt+Shift+KeyP')
  await expect(page.locator('.dx-menu')).toHaveAttribute('data-owner', 'Viewer')
  await page.keyboard.press('Escape')
  await expect(appTab).toBeFocused()
  await appTab.press('Alt+Shift+KeyP')
  await appTab.click({ position: { x: 12, y: 300 } })
  await expect(page.getByRole('menu')).toHaveCount(0)
  await drag(page, tab(page, 'logs-tab'), appTab)
  await expect(page.locator('.dx-target')).toHaveText('Stack as tab')
  await page.mouse.up()
  await expect(panel(page, 'Viewer')).toBeHidden()
  await expect(panel(page, 'logs-tab')).toBeVisible()
})

test('both keyboard cycles use the same ID ordering across locales', async ({ page }) => {
  await tab(page, 'logs').press('Alt+Shift+KeyF')
  await tab(page, 'Viewer').press('Alt+Shift+KeyF')
  for (const key of ['ArrowRight', 'ArrowDown']) {
    await tab(page, 'logs-tab').press('Alt+Shift+' + key)
    await expect(tab(page, 'Viewer')).toBeFocused()
    await page.keyboard.press('Alt+Shift+' + key)
    await expect(tab(page, 'logs')).toBeFocused()
  }
})

test('a nested workspace routes shortcuts to its own panel even when IDs overlap', async ({ page }) => {
  const outer = panel(page, 'Viewer').first()
  await outer.evaluate(mountWorkspace)
  const inner = outer.locator('main')
  await tab(inner, 'logs-tab').press('Alt+Shift+KeyP')
  await expect(page.getByRole('menu')).toHaveCount(1)
  await expect(inner.getByRole('menu')).toHaveAttribute('data-owner', 'logs-tab')
  await page.keyboard.press('Escape')
  await expect(tab(inner, 'logs-tab')).toBeFocused()
  await panel(inner, 'logs-tab').getByRole('button').focus()
  await expect(page.locator('body > main > .dx-chrome > .dx-group[data-active=true]')).toHaveAttribute(
    'data-group',
    'Viewer',
  )
})

test('DOM slots clean up independently and honour allowed drag sources', async ({ page: p }) => {
  await p.evaluate(() => {
    window.counts = { starts: 0, ends: 0, menus: 0, drops: 0, parts: 0 }
    const counts = window.counts
    const render = ({ element }) => {
      counts.parts++
      element.dataset.mounted = 'true'
      return () => {
        counts.parts--
      }
    }
    window.workspace.setAppearance({
      defaults: { header: { height: 55 }, dragHandle: { source: 'handle', position: 'right' } },
      panels: {
        Viewer: {
          material: { type: 'glass', tint: '#133753' },
          shape: {
            type: 'polygon',
            points: [
              [0, 0],
              [1, 0],
              [1, 1],
              [0.1, 1],
              [0, 0.8],
            ],
          },
        },
      },
      reducedTransparency: true,
      background: ({ element }) => {
        counts.starts++
        element.dataset.running = 'yes'
        return () => {
          counts.ends++
        }
      },
      components: {
        header: render,
        tab: render,
        actions: render,
        surface: render,
        dragHandle: render,
        divider: render,
        menu: () => {
          counts.menus++
          return () => {
            counts.menus--
          }
        },
        dropIndicator: () => {
          counts.drops++
          return () => {
            counts.drops--
          }
        },
      },
    })
  })
  const counts = () => p.evaluate(() => window.counts)
  const face = p.locator('.dx-group[data-group=Viewer]')
  await expect(face).toHaveCSS('backdrop-filter', 'none')
  await expect(face).toHaveCSS('background-image', /19, 55, 83/)
  await expect(p.locator('.dx-grip').first()).toHaveAttribute('data-required', 'true')
  await expect(tab(p, 'logs-tab')).not.toHaveAttribute('draggable', 'true')
  await expect(p.locator('.dx-header').first()).toHaveCSS('height', '55px')
  expect((await counts()).parts).toBeGreaterThan(5)
  await p.locator('[data-action=menu]').first().click()
  expect((await counts()).menus).toBe(1)
  await p.keyboard.press('Escape')
  expect((await counts()).menus).toBe(0)
  await drag(p, p.locator('.dx-group[data-group=logs-tab] .dx-grip'), panel(p, 'Viewer'))
  expect((await counts()).drops).toBe(1)
  await p.mouse.up()
  expect((await counts()).drops).toBe(0)
  await p.evaluate(() => window.workspace.setAppearance(undefined))
  expect(await counts()).toEqual({ starts: 1, ends: 1, menus: 0, drops: 0, parts: 0 })
})

test('style edits keep the backdrop, while hidden headers give focus to the panel body', async ({
  page: p,
}) => {
  const result = await p.evaluate(() => {
    let mounts = 0,
      stops = 0
    const background = ({ element }) => {
      mounts++
      element.textContent = 'Stable'
      return () => {
        stops++
      }
    }
    const host = window.workspace
    host.setAppearance({ background })
    const first = document.querySelector('.dx-backdrop')
    host.setAppearance({
      background,
      defaults: { header: { position: 'hidden' }, border: { width: 3 } },
    })
    host.focus('Viewer')
    return { mounts, stops, same: first === document.querySelector('.dx-backdrop') }
  })
  expect(result).toEqual({ mounts: 1, stops: 0, same: true })
  await expect(panel(p, 'Viewer')).toBeFocused()
  await expect(panel(p, 'Viewer')).toHaveAccessibleName('Viewer')
  await expect(tab(p, 'Viewer')).toBeHidden()
  await p.keyboard.press('Alt+Shift+p')
  const menu = p.getByRole('menu')
  await expect(menu).toBeVisible()
  const viewer = await panel(p, 'Viewer').boundingBox()
  expect((await menu.boundingBox()).x).toBeGreaterThanOrEqual(viewer.x)
  await p.keyboard.press('Escape')
  await expect(panel(p, 'Viewer')).toBeFocused()
  await p.evaluate(() =>
    window.workspace.setAppearance({ defaults: { header: { position: 'bottom' } } }),
  )
  const trigger = p.locator('[data-group=Viewer] [data-action=menu]')
  await trigger.click()
  const bounds = await menu.boundingBox()
  expect(bounds.y + bounds.height).toBeLessThan((await trigger.boundingBox()).y)
})

test('shader and video backgrounds fall back without starting work when effects are disabled', async ({
  page,
}) => {
  const results = await page.evaluate(() => {
    const { shaderBackground, videoBackground } = window.Dex
    const host = window.workspace
    const fallback = '#133753'
    const shader = shaderBackground({ fallback })
    const video = videoBackground('data:,', fallback)
    let contexts = 0
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function () {
      contexts++
      throw new Error('No GPU')
    }
    const read = () => {
      const layer = document.querySelector('.dx-backdrop')
      return [contexts, layer.childElementCount, layer.style.backgroundColor]
    }
    try {
      const values = []
      for (const pref of ['lowPower', 'reducedMotion', 'reducedTransparency']) {
        for (const background of [shader, video]) {
          host.setAppearance({ background, [pref]: true })
          values.push(read())
        }
      }
      host.setAppearance({ background: shader })
      values.push(read())
      host.setAppearance({ background: video })
      const player = document.querySelector('.dx-backdrop video')
      const flags = [player.muted, player.loop, player.playsInline]
      host.setAppearance()
      return { values, flags, released: !player.isConnected && !player.hasAttribute('src') }
    } finally {
      HTMLCanvasElement.prototype.getContext = original
    }
  })
  expect(results.values).toEqual([0, 0, 0, 0, 0, 0, 1].map((n) => [n, 0, 'rgb(19, 55, 83)']))
  expect(results.flags).toEqual([true, true, true])
  expect(results.released).toBe(true)
})

test('a custom shader renders pixels, pauses for reduced motion and falls back to CSS on error', async ({
  page,
}) => {
  const gpu = await page.evaluate(() => {
    const { shaderBackground } = window.Dex
    const background = shaderBackground({
      fallback: '#133753',
      fragment: `
        precision mediump float;
        varying vec2 uv;
        uniform float time;
        uniform vec2 resolution;
        void main() {
          gl_FragColor = vec4(0.5 + 0.5 * sin(time * 3.0), uv.y, resolution.x / 1024.0, 1.0);
        }`,
    })
    // Only the background is visible, so a change in pixels must come from the fragment.
    window.workspace.setAppearance({ background })
    document.querySelectorAll('.dx-body, .dx-chrome').forEach((el) => {
      el.style.display = 'none'
    })
    const canvas = document.querySelector('.dx-backdrop canvas')
    return !!canvas
  })
  const canvas = page.locator('.dx-backdrop canvas')
  if (gpu) {
    await expect(canvas).toBeVisible()
    await expect.poll(() => canvas.evaluate((el) => el.width)).toBeGreaterThan(300)
    const first = await canvas.screenshot()
    await expect.poll(async () => !(await canvas.screenshot()).equals(first)).toBe(true)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(canvas).toHaveCount(0)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(canvas).toHaveCount(1)
  }
  await page.evaluate(() =>
    window.workspace.setAppearance({
      background: window.Dex.shaderBackground({ fragment: 'bad fragment', fallback: '#133753' }),
    }),
  )
  await expect(canvas).toHaveCount(0)
  await expect(page.locator('.dx-backdrop')).toHaveCSS('background-color', 'rgb(19, 55, 83)')
})

test('polygon cutouts exclude drop targets and the glow follows the visible border', async ({
  page: p,
}) => {
  await p.evaluate(() =>
    window.workspace.setAppearance({
      reducedMotion: true,
      panels: {
        Viewer: {
          border: { glow: 3 },
          effects: { hoverGlow: 18 },
          shape: {
            type: 'polygon',
            points: [
              [0, 0],
              [1, 0],
              [1, 1],
              [0.3, 1],
              [0, 0.65],
            ],
          },
        },
      },
    }),
  )
  const face = p.locator('.dx-group[data-group=Viewer]')
  const halo = p.locator('.dx-halo')
  const r = await face.boundingBox()
  await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2)
  await expect(halo).toHaveCSS('stroke-width', '18px')
  expect(await halo.locator('polygon').getAttribute('points')).toBe(
    await face.locator('polygon').getAttribute('points'),
  )
  await drag(p, tab(p, 'logs-tab'), panel(p, 'Viewer'))
  await p.mouse.move(r.x + 22, r.y + r.height - 48, { steps: 5 })
  await expect(p.locator('.dx-target')).toHaveAttribute('data-invalid', 'true')
  await p.mouse.up()
  await expect(p.locator('.dx-target')).toBeHidden()
  await expect(panel(p, 'Viewer')).toBeVisible()
  await expect(panel(p, 'logs-tab')).toBeVisible()
  await p.evaluate(() => window.workspace.setAppearance())
  await expect(halo).toHaveCount(0)
})

test('replacing a whole header retains keyboard access and a named panel', async ({ page: p }) => {
  await p.evaluate(() => {
    window.workspace.setAppearance({
      components: {
        header: ({ element, label }) => {
          element.textContent = label
        },
      },
    })
    window.workspace.focus('Viewer')
  })
  const viewer = panel(p, 'Viewer')
  await expect(viewer).toBeFocused()
  await expect(viewer).toHaveAccessibleName('Viewer')
  await viewer.press('Alt+Shift+KeyP')
  await expect(p.getByRole('menu')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(viewer).toBeFocused()
})

test('the floating resize target stays clear of a bottom menu and grip', async ({ page }) => {
  await page.evaluate(() => {
    window.workspace.setAppearance({
      defaults: {
        header: { position: 'bottom', height: 54 },
        border: { width: 4 },
        dragHandle: { position: 'right', source: 'handle' },
      },
    })
    window.workspace.invoke('floating', 'Viewer')
  })
  const frame = page.locator('.dx-group[data-group=Viewer]')
  const grip = frame.locator('.dx-grip')
  const corner = page.locator('.dx-corner[data-for=Viewer]')
  const r = await corner.boundingBox()
  expect(r.y + r.height).toBeLessThanOrEqual((await frame.locator('.dx-header').boundingBox()).y + 1)
  await frame.locator('[data-action=menu]').click()
  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Escape')
  const g = await grip.boundingBox()
  const b = await frame.boundingBox()
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2)
  await page.mouse.down()
  await page.mouse.move(g.x + g.width / 2 - 36, g.y + g.height / 2 - 20, { steps: 5 })
  await page.mouse.up()
  expect((await frame.boundingBox()).x).toBeLessThan(b.x - 22)
  const c = await corner.boundingBox()
  await page.mouse.move(c.x + 12, c.y + 12)
  await page.mouse.down()
  await page.mouse.move(c.x + 40, c.y + 40, { steps: 5 })
  await page.mouse.up()
  expect((await frame.boundingBox()).width).toBeGreaterThan(b.width + 15)
})

test('replacing a focused header preserves keyboard access to its body', async ({ page }) => {
  await tab(page, 'Viewer').click()
  await page.evaluate(() => {
    window.workspace.setAppearance({
      components: {
        header({ element, label }) {
          element.textContent = label
        },
      },
    })
  })
  await expect(panel(page, 'Viewer')).toBeFocused()
  await page.keyboard.press('Alt+Shift+KeyP')
  await expect(page.getByRole('menu')).toHaveAttribute('data-owner', 'Viewer')
  await page.keyboard.press('Escape')
  await expect(panel(page, 'Viewer')).toBeFocused()
})

test('a compact app can still place an options menu beside an inactive panel', async ({ page }) => {
  await page.evaluate(() => window.workspace.setMode('single'))
  const nav = page.locator('.dx-nav-tab[data-tab=Viewer]')
  await nav.press('Shift+F10')
  const r = await page.getByRole('menu').boundingBox()
  const edge = (await nav.boundingBox()).x
  expect(r.x + r.width).toBeGreaterThan(edge)
  await page.keyboard.press('Escape')
  await expect(nav).toBeFocused()
})

test('a panel menu opens within the viewport on a scrolling page', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 630 })
  await page.evaluate(() => {
    const { workspace, stack, split } = window.Dex
    const host = window.workspace
    host.root.style.height = '1400px'
    host.run({
      type: 'restore',
      layout: workspace(split('y', 0.37, stack('logs-tab', 'logs'), stack('Viewer'))),
    })
  })
  const trigger = page.locator('.dx-group[data-group=Viewer] [data-action=menu]')
  await trigger.click()
  const bounds = await page.locator('.dx-menu').boundingBox()
  expect(bounds.y).toBeGreaterThanOrEqual(0)
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(630)
})

test('bringing a float forward does not swap headers mid-resize', async ({ page }) => {
  await page.evaluate(() => {
    const host = window.workspace
    host.run({ type: 'float', id: 'logs', frame: { x: 0.1, y: 0.1, w: 0.3, h: 0.5 } })
    host.run({ type: 'float', id: 'Viewer', frame: { x: 0.55, y: 0.2, w: 0.32, h: 0.45 } })
  })
  const viewer = page.locator('.dx-group[data-group=Viewer]')
  const first = page.locator('.dx-group[data-group=logs]')
  const corner = await page.locator('.dx-corner[data-for=logs]').boundingBox()
  const original = await viewer.boundingBox()
  const before = await first.boundingBox()
  const x = corner.x + 10,
    y = corner.y + 10
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 42, y + 10, { steps: 5 })
  await expect.poll(async () => (await first.boundingBox()).width).toBeGreaterThan(before.width + 35)
  expect(await viewer.boundingBox()).toEqual(original)
  await page.mouse.up()
  expect((await first.boundingBox()).x).toBeCloseTo(before.x)
})

test('focusing an already visible docked panel keeps existing controls mounted', async ({ page }) => {
  const header = await page.locator('.dx-group[data-group=Viewer] .dx-header').elementHandle()
  await page.evaluate(() => window.workspace.select('Viewer'))
  expect(await header.evaluate((el) => el.isConnected)).toBe(true)
  await expect(page.locator('.dx-group[data-group=Viewer]')).toHaveAttribute('data-active', 'true')
  await page.evaluate(() => window.workspace.select('logs'))
  await expect(panel(page, 'logs')).toBeVisible()
  await expect(panel(page, 'logs-tab')).toBeHidden()
})

test('changing only a material reuses controls and clears stale filters', async ({ page }) => {
  await page.evaluate(() => {
    const { workspace, stack, split } = window.Dex
    const host = window.workspace
    host.run({
      type: 'restore',
      layout: workspace(
        split('x', 0.5, stack('Viewer'), split('y', 0.5, stack('logs-tab'), stack('logs'))),
      ),
    })
    host.setAppearance({
      defaults: { shape: { type: 'continuous' }, material: { type: 'glass', opacity: 0.65, blur: 8 } },
    })
  })
  const viewer = page.locator('.dx-group[data-group=Viewer]')
  const header = await viewer.locator('.dx-header').elementHandle()
  await page.evaluate(() =>
    window.workspace.setAppearance({
      defaults: { shape: { type: 'continuous' }, material: { type: 'solid' } },
    }),
  )
  await expect(viewer).toHaveAttribute('data-material', 'solid')
  expect(await viewer.evaluate((el) => el.style.getPropertyValue('--dx-filter'))).toBe('')
  expect(await header.evaluate((el) => el.isConnected)).toBe(true)
  await page.evaluate(() =>
    window.workspace.setAppearance({
      defaults: {
        shape: { type: 'square' },
        material: { type: 'acrylic' },
        header: { position: 'bottom' },
      },
    }),
  )
  await expect(viewer).toHaveAttribute('data-shape', 'square')
  await expect(viewer).toHaveAttribute('data-header', 'bottom')
  expect(await header.evaluate((el) => el.isConnected)).toBe(false)
  expect(await panel(page, 'Viewer').evaluate((el) => el.style.getPropertyValue('--dx-body-clip'))).toBe(
    '',
  )
})

test('undo releases only copies when an application switches the active panel catalog', async ({
  page,
}) => {
  const result = await page.evaluate(() => {
    const { PanelStore, PanelWorkspace, workspace, stack } = window.Dex
    const all = { editor: { clone: true }, dashboard: {} }
    let active = new PanelStore(workspace(stack('editor', 'dashboard')), all)
    let notify
    const adapter = {
      get layout() {
        return active.layout
      },
      get catalog() {
        return active.catalog
      },
      source: (id) => active.source(id),
      policy: (id) => active.policy(id),
      subscribe(fn) {
        notify = fn
        return () => {}
      },
    }
    const released = []
    const mount = (_, id) => () => released.push(id)
    const root = document.createElement('main')
    root.style.cssText = 'width:940px;height:540px'
    document.body.append(root)
    const host = new PanelWorkspace(root, adapter, {
      panels: {
        editor: { title: 'Editor', mount },
        dashboard: { title: 'Dashboard', mount },
      },
    })
    const dashboard = host.bodies.get('dashboard')
    const full = active
    active = new PanelStore(workspace(stack('editor')), { editor: all.editor })
    dashboard.remove()
    notify({ reason: 'policy' })
    active.subscribe(notify)
    active.clone('editor')
    active.history('undo')
    const same = host.bodies.get('dashboard') === dashboard
    active = full
    if (same) notify({ reason: 'policy' })
    const restored = dashboard.isConnected
    const stops = released.slice()
    host.destroy()
    return { same, restored, stops }
  })
  expect(result).toEqual({ same: true, restored: true, stops: ['editor.2'] })
})

test('each DOM copy mounts and releases exactly once per lifetime and inherits its source style', async ({
  page,
}) => {
  const result = await page.evaluate(() => {
    window.workspace.destroy()
    const { PanelStore, stack, workspace, PanelWorkspace } = window.Dex
    const store = new PanelStore(workspace(stack('editor')), { editor: { split: true, clone: true } })
    const events = []
    const host = new PanelWorkspace(document.querySelector('main'), store, {
      panels: {
        editor: {
          title: 'Editor',
          mount(body, id, from) {
            events.push('mount ' + id + (from ? ' from ' + from : ''))
            body.textContent = id
            return () => events.push('release ' + id)
          },
        },
      },
      appearance: { panels: { editor: { header: { position: 'bottom' } } } },
      allowTearOff: (id) => id !== 'editor',
    })
    const original = host.bodies.get('editor')
    const copy = store.split('editor', 'x')
    const group = host.main.projection.groups[1]
    const header = host.main.skin.resolve(group).header.position
    const tearOff = host.canTearOff(copy)
    const tab = store.clone(copy)
    store.closeCopy(tab)
    host.history('undo')
    host.history('redo')
    store.closeCopy(copy)
    const stable = original === host.bodies.get('editor')
    host.destroy()
    return { events, header, tearOff, stable }
  })
  expect(result).toEqual({
    events: [
      'mount editor',
      'mount editor.2 from editor',
      'mount editor.3 from editor.2',
      'release editor.3',
      'mount editor.3',
      'release editor.3',
      'release editor.2',
      'release editor',
    ],
    header: 'bottom',
    tearOff: false,
    stable: true,
  })
})

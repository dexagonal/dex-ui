import { buildSync } from 'esbuild'
import { test, expect, tab, panel, drag } from './fixtures.mjs'

// Exercise the public DOM adapter with valid consumer IDs and application markup.
const bundle = buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents:
      "export { PanelStore, stack, split, workspace } from '@dexagonal/panels'\n" +
      "export { PanelWorkspace } from '@dexagonal/panels-dom'",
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
  new PanelWorkspace(root, new PanelStore(layout, catalog), { panels })
}

test.beforeEach(async ({ page }) => {
  await page.addStyleTag({ path: 'packages/dom/src/style.css' })
  await page.addScriptTag({ content: bundle })
  await page.locator('body').evaluate(mountWorkspace)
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

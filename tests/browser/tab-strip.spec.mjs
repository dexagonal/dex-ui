import { buildSync } from 'esbuild'
import { test, expect, tab, child, panel } from './fixtures.mjs'

const source = buildSync({
  stdin: {
    resolveDir: process.cwd(),
    loader: 'jsx',
    contents: `
      import React, { StrictMode } from 'react'
      import { createRoot } from 'react-dom/client'
      import { PanelStore, workspace, split, stack } from '@dexagonal/panels'
      import { Panels } from '@dexagonal/panels-react'

      const ids = ['chat', 'issue', 'review', 'terminal', 'browser', 'build', 'changes', 'task']
      const labels = {
        chat: 'Conversation', issue: 'Issue', review: 'Code review', terminal: 'Terminal',
        browser: 'Browser', build: 'Build', changes: 'Changes', task: 'Selected task'
      }
      const panels = Object.fromEntries([...ids, 'side', 'bottom'].map(id => [id, { title: labels[id] ?? id }]))
      const layout = workspace(split('x', .53, stack(...ids), split('y', .5, stack('side'), stack('bottom'))))
      const catalog = Object.fromEntries(Object.keys(panels).map(id => [id, {}]))
      const store = new PanelStore(layout, catalog)
      const components = {
        Tab: ({ children }) => <><svg className="badge" aria-hidden="true" />{children}</>,
        Actions: ({ children }) => <><button style={{ width: 68 }}>Action</button>{children}</>
      }
      const root = createRoot(document.querySelector('main'))
      const options = { panels }
      const appearance = { defaults: { tabs: { gap: 2 } } }
      window.mount = custom => root.render(
        <StrictMode>
          <Panels ref={h => { window.host = h }} store={store} options={options}
            appearance={appearance} components={custom ? components : undefined}>
            {() => <button onClick={() => window.host.select('task', true)}>Open task</button>}
          </Panels>
        </StrictMode>
      )
      window.ids = ids
      window.stopPanels = () => root.unmount()
    `,
  },
  define: { 'process.env.NODE_ENV': '"development"' },
  bundle: true,
  write: false,
}).outputFiles[0].text

test.use({ viewport: { width: 1050, height: 768 } })
test.beforeEach(async ({ page }) => {
  await page.setContent('<style>body{margin:0}main{height:540px}</style><main></main>')
  await page.addStyleTag({ path: 'packages/dom/src/style.css' })
  await page.addScriptTag({ content: source })
})

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.stopPanels())
  await expect(page.locator('.dx-chrome')).toHaveCount(0)
  expect(await page.pageErrors()).toEqual([])
})

async function mount(p, custom = true) {
  await p.evaluate((custom) => window.mount(custom), custom)
  await expect(tab(p, 'chat')).toBeVisible()
  if (custom) await expect(tab(p, 'chat').locator('.badge')).toBeAttached()
}

const nav = (p, id) => p.locator('.dx-nav-tab[data-tab="' + id + '"]')
const settle = (p) =>
  p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))

// Locator.click(), focus() and scrollIntoViewIfNeeded() would mask the bug.
async function visible(item) {
  await expect(item).toHaveAttribute('aria-selected', 'true')
  await expect
    .poll(() =>
      item.evaluate((el) => {
        const bar = el.parentElement
        const box = el.getBoundingClientRect()
        const bounds = bar.getBoundingClientRect()
        const css = getComputedStyle(bar)
        const scale = bounds.width / bar.offsetWidth
        const left = bounds.left + parseFloat(css.borderLeftWidth) * scale
        const right = bounds.right - parseFloat(css.borderRightWidth) * scale
        return Math.min(box.left - left, right - box.right)
      }),
    )
    .toBeGreaterThanOrEqual(-1)
}

test('React tabs reveal selection after mounting, restore, sibling growth and resize', async ({
  page: p,
}) => {
  await mount(p)
  await panel(p, 'chat').getByText('Open task').click()
  const task = tab(p, 'task')
  await expect(task).toBeFocused()
  await visible(task)
  await p.keyboard.press('Home')
  await visible(tab(p, 'chat'))
  await p.keyboard.press('End')
  await visible(task)
  const saved = await p.evaluate(() => window.host.store.layout)
  await p.evaluate(() => window.host.select('chat'))
  await visible(tab(p, 'chat'))
  await p.evaluate((layout) => window.host.run({ type: 'restore', layout }), saved)
  await visible(task)
  await p.setViewportSize({ width: 930, height: 768 })
  await settle(p)
  await visible(task)
  // Only an earlier tab changes. Neither the active button nor the strip is resized.
  await tab(p, 'issue')
    .locator('.badge')
    .evaluate((svg) => (svg.style.width = '75px'))
  await settle(p)
  await visible(task)
  await task.evaluate(
    (el) => (el.closest('.dx-header').querySelector('.dx-tools button').style.width = '122px'),
  )
  await settle(p)
  await visible(task)
})

test('clicking the exposed part of a clipped React tab brings the entire button into view', async ({
  page: p,
}) => {
  await mount(p)
  const item = tab(p, 'changes')
  const point = await item.evaluate((el) => {
    const strip = el.parentElement
    const bounds = strip.getBoundingClientRect()
    strip.scrollLeft += el.getBoundingClientRect().left - bounds.right + 15
    const b = el.getBoundingClientRect()
    return {
      x: b.left + 6,
      y: b.top + b.height / 2,
      clipped: b.left < bounds.right && b.right > bounds.right,
    }
  })
  expect(point.clipped).toBe(true)
  await p.mouse.click(point.x, point.y)
  await visible(item)
  await expect(item).toBeFocused()
  await expect(item).toHaveCSS('outline-style', 'none')
})

test('long titles fit the strip in a scaled, right-to-left workspace', async ({ page: p }) => {
  await mount(p)
  await p.evaluate(() => {
    const host = window.host
    host.setTheme('dark')
    host.root.dir = 'rtl'
    host.root.style.transform = 'scale(0.8)'
    host.view('terminal').title = 'Long title '.repeat(20)
    host.select('terminal', true)
  })
  const item = tab(p, 'terminal')
  await visible(item)
  expect(await item.locator('.dx-title').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  const positions = await item.evaluate((el) =>
    Array.from({ length: 4 }, () => {
      window.host.focus('terminal')
      return el.parentElement.scrollLeft
    }),
  )
  expect(new Set(positions).size).toBe(1)
  await p.keyboard.press('Home')
  await visible(tab(p, 'chat'))
})

test('focusing a visible pane with default controls reveals its scrolled-away active tab', async ({
  page: p,
}) => {
  await mount(p, false)
  await p.evaluate(() => window.host.select('task'))
  const item = tab(p, 'task')
  await visible(item)
  await p.evaluate(() => window.host.select('side'))
  await item.evaluate((el) => (el.parentElement.scrollLeft = 0))
  await settle(p)
  expect(await item.evaluate((el) => el.parentElement.scrollLeft)).toBe(0)
  await p.evaluate(() => window.host.select('task'))
  await visible(item)
})

test('a pointer switch keeps keyboard navigation and a keyboard switch restores the ring', async ({
  page: p,
}) => {
  await mount(p)
  const issue = tab(p, 'issue')
  await issue.click()
  await expect(issue).toBeFocused()
  await expect(issue).toHaveCSS('outline-style', 'none')
  await p.keyboard.press('ArrowRight')
  const review = tab(p, 'review')
  await expect(review).toBeFocused()
  await expect(review).toHaveCSS('outline-style', 'solid')
  await issue.click()
  await expect(issue).toHaveCSS('outline-style', 'none')
  await p.keyboard.press('ArrowLeft')
  await expect(tab(p, 'chat')).toBeFocused()
  await expect(tab(p, 'chat')).toHaveCSS('outline-style', 'solid')
})

test('forced colours distinguish selection from keyboard focus', async ({ page: p }) => {
  await p.emulateMedia({ forcedColors: 'active' })
  await mount(p)
  const issue = tab(p, 'issue')
  await issue.click()
  await expect(issue).toHaveCSS('outline-style', 'none')
  await expect(issue.locator('.dx-title')).toHaveCSS('text-decoration-line', 'underline')
  await p.keyboard.press('ArrowRight')
  await expect(tab(p, 'review')).toHaveCSS('outline-style', 'solid')
  await expect(issue.locator('.dx-title')).toHaveCSS('text-decoration-line', 'none')
})

test('programmatic tab focus scrolls only its strip and allows subsequent manual scrolling', async ({
  page: p,
}) => {
  await mount(p)
  await p.evaluate(() => {
    document.body.style.height = '3000px'
    const main = document.querySelector('main')
    main.style.marginTop = '1100px'
    main.style.width = '640px'
    main.style.overflow = 'auto'
    window.host.root.style.width = '1050px'
    main.scrollLeft = 88
    window.scrollTo(0, 100)
  })
  await settle(p)
  await p.evaluate(() => window.host.select('task', true))
  const item = tab(p, 'task')
  await visible(item)
  expect(await p.evaluate(() => [window.scrollY, document.querySelector('main').scrollLeft])).toEqual([
    100, 88,
  ])
  const strip = item.locator('..')
  await strip.evaluate((el) => {
    el.scrollLeft = 35
  })
  await settle(p)
  expect(await strip.evaluate((el) => el.scrollLeft)).toBeCloseTo(35, 0)
  // An unrelated badge update must not pull the strip back to the selection.
  await tab(p, 'issue')
    .locator('.badge')
    .evaluate((svg) => (svg.style.width = '26px'))
  await settle(p)
  expect(await strip.evaluate((el) => el.scrollLeft)).toBeCloseTo(35, 0)
  await p.evaluate(() => {
    window.host.select('side')
    window.host.select('bottom')
  })
  await settle(p)
  expect(await strip.evaluate((el) => el.scrollLeft)).toBeCloseTo(35, 0)
  await p.evaluate(() => window.host.select('task', true))
  await visible(item)
  await p.keyboard.press('Home')
  await visible(tab(p, 'chat'))
  expect(await p.evaluate(() => [window.scrollY, document.querySelector('main').scrollLeft])).toEqual([
    100, 88,
  ])
})

test.describe('touch', () => {
  test.use({ hasTouch: true })
  test('compact React switcher handles touch, keyboard selection and resizing', async ({ page: p }) => {
    await p.setViewportSize({ width: 390, height: 768 })
    await mount(p)
    await p.evaluate(() => window.host.select('task', true))
    await visible(nav(p, 'task'))
    await p.setViewportSize({ width: 320, height: 714 })
    await settle(p)
    await visible(nav(p, 'task'))
    await nav(p, 'changes').tap()
    await expect(nav(p, 'changes')).toBeFocused()
    await expect(nav(p, 'changes')).toHaveCSS('outline-style', 'none')
    await p.keyboard.press('Home')
    await expect(nav(p, 'chat')).toBeFocused()
    await visible(nav(p, 'chat'))
    await p.keyboard.press('End')
    await expect(nav(p, 'bottom')).toBeFocused()
    await expect(nav(p, 'bottom')).toHaveCSS('outline-style', 'solid')
    await visible(nav(p, 'bottom'))
  })
})

test('detached React tabs use the popup layout and input mode', async ({ page: p }) => {
  await mount(p)
  const other = await child(p, 'side')
  await expect(tab(other, 'side')).toBeFocused()
  await expect(tab(other, 'side')).toHaveCSS('outline-style', 'none')
  await other.locator('.dx-satellite').evaluate((el) => (el.style.width = '635px'))
  await p.evaluate(() => {
    const host = window.host
    const windowId = host.getSurface('side').id
    for (const id of window.ids) host.run({ type: 'place', id, window: windowId, zone: 'stack' })
    host.select('side')
  })
  await expect(tab(other, 'issue').locator('.badge')).toBeAttached()
  await tab(other, 'issue').click()
  await expect(tab(other, 'issue')).toBeFocused()
  await expect(tab(other, 'issue')).toHaveCSS('outline-style', 'none')
  await other.keyboard.press('End')
  await expect(tab(other, 'task')).toBeFocused()
  await expect(tab(other, 'task')).toHaveCSS('outline-style', 'solid')
  await visible(tab(other, 'task'))
  await other.keyboard.press('Home')
  await visible(tab(other, 'side'))
  await expect(tab(other, 'side')).toHaveCSS('outline-style', 'solid')
  await p.bringToFront()
  await panel(p, 'bottom').getByText('Open task').click()
  await expect(tab(other, 'task')).toBeFocused()
  await expect(tab(other, 'task')).toHaveCSS('outline-style', 'none')
  await visible(tab(other, 'task'))
  await other.locator('.dx-satellite').evaluate((el) => (el.style.width = '605px'))
  await settle(other)
  await visible(tab(other, 'task'))
  expect(await other.pageErrors()).toEqual([])
  await other.close()
  await expect(panel(p, 'task')).toHaveCount(1)
})
for (const axis of ['x', 'y']) {
  test(
    'the first and subsequent ' +
      axis +
      ' divider grabs highlight only the grip, then keyboard resize shows focus',
    async ({ page: p }) => {
      await mount(p, false)
      await p.evaluate(() => {
        window.host.root.style.setProperty('--dx-accent', 'rgb(66, 104, 170)')
        window.host.select('task')
      })
      await visible(tab(p, 'task'))
      const handle = p.locator('.dx-divider[data-axis=' + axis + ']')
      const value = () => handle.getAttribute('aria-valuenow')
      const start = await value()
      for (const delta of [28, -28]) {
        const r = await handle.boundingBox()
        const x = r.x + r.width / 2,
          y = r.y + r.height / 2
        await p.mouse.move(x, y)
        await p.mouse.down()
        for (const d of [0, delta]) {
          await p.mouse.move(x + (axis === 'x' ? d : 0), y + (axis === 'y' ? d : 0))
          await expect(handle).toBeFocused()
          await expect(handle).toHaveCSS('outline-style', 'none')
          expect(
            await handle.evaluate((el) => {
              const grip = getComputedStyle(el, '::after')
              return grip.transform === 'none' && grip.backgroundColor === 'rgb(66, 104, 170)'
            }),
          ).toBe(true)
        }
        await settle(p)
        await visible(tab(p, 'task'))
        await p.mouse.up()
        await expect(handle).toBeFocused()
        await expect(handle).toHaveCSS('outline-style', 'none')
        if (delta > 0) expect(await value()).not.toBe(start)
      }
      const before = await value()
      await p.keyboard.press(axis === 'x' ? 'ArrowRight' : 'ArrowDown')
      await expect(handle).toBeFocused()
      expect(await value()).not.toBe(before)
      await expect(handle).toHaveCSS('outline-style', 'solid')
      expect(await handle.evaluate((el) => getComputedStyle(el, '::after').transform)).not.toBe('none')
      await handle.click()
      await expect(handle).toHaveCSS('outline-style', 'none')
    },
  )
}

test('default, underline, pill and boxed tabs keep their dimensions when hovered and selected', async ({
  page: p,
}) => {
  await mount(p, false)
  const buttons = p.locator('.dx-tabs .dx-tab').filter({ hasText: /Conversation|Issue|Code review/ })
  const sizes = () =>
    buttons.evaluateAll((items) =>
      items.map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return { x, y, width, height, weight: getComputedStyle(el).fontWeight }
      }),
    )
  for (const style of [undefined, 'underline', 'pill', 'boxed', 'plain']) {
    await p.mouse.move(0, 0)
    await p.evaluate((style) => {
      window.host.select('chat')
      window.host.setAppearance({ defaults: { tabs: { style, gap: 3 } } })
    }, style)
    const initial = await sizes()
    const fill = () =>
      tab(p, 'issue').evaluate((el) => {
        const css = getComputedStyle(el, '::before')
        return [css.top, css.bottom, css.borderRadius]
      })
    await tab(p, 'issue').hover()
    const hover = await fill()
    expect(await sizes(), style).toEqual(initial)
    await tab(p, 'issue').click()
    expect(await sizes(), style).toEqual(initial)
    if (style === 'pill' || style === 'boxed') {
      await p.mouse.move(0, 0)
      expect(await fill(), style).toEqual(hover)
      expect(hover).toEqual(['4px', '4px', style === 'pill' ? '100px' : '5px'])
    }
  }
})

test('the tab highlight, spacing, colours and underline respond to appearance settings', async ({
  page: p,
}) => {
  await mount(p, false)
  await p.evaluate(() =>
    window.host.setAppearance({
      defaults: {
        tabs: { style: 'boxed', gap: 6, padding: 12, selection: '#112233' },
        tokens: {
          '--dx-hover': '#203040',
          '--dx-tab-highlight-inset': '5px 1px',
          '--dx-tab-radius': '7px',
          '--dx-tab-underline-inset': '9px',
          '--dx-tab-underline-height': '3px',
          '--dx-tab-underline-radius': '2px',
          '--dx-tab-underline-color': '#735491',
        },
      },
      panels: { review: { tabs: { style: 'underline' } } },
    }),
  )
  const issue = tab(p, 'issue')
  await expect(issue.locator('..')).toHaveCSS('gap', '6px')
  await expect(issue).toHaveCSS('padding-left', '12px')
  await issue.hover()
  const highlight = () =>
    issue.evaluate((el) => {
      const css = getComputedStyle(el, '::before')
      return [css.top, css.left, css.borderRadius, css.backgroundColor]
    })
  expect(await highlight()).toEqual(['5px', '1px', '7px', 'rgb(32, 48, 64)'])
  await issue.click()
  await p.mouse.move(0, 0)
  expect(await highlight()).toEqual(['5px', '1px', '7px', 'rgb(17, 34, 51)'])
  const review = tab(p, 'review')
  await review.click()
  expect(
    await review.evaluate((el) => {
      const line = getComputedStyle(el, '::after')
      return [line.left, line.right, line.height, line.borderRadius, line.backgroundColor]
    }),
  ).toEqual(['9px', '9px', '3px', '2px', 'rgb(115, 84, 145)'])
})

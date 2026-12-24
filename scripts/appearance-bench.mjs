import { chromium } from '@playwright/test'
import { buildSync } from 'esbuild'
import { strict as assert } from 'node:assert'

// Include browser layout work but exclude display sync, paint, and time spent creating fixtures.
const src = buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents:
      "export { PanelStore, split, stack, workspace } from '@dexagonal/panels';" +
      "export { PanelWorkspace } from '@dexagonal/panels-dom'",
  },
  bundle: true,
  write: false,
  minify: true,
  globalName: 'Dex',
}).outputFiles[0].text
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1680, height: 980 } })
  await page.addStyleTag({ path: 'packages/dom/src/style.css' })
  await page.addScriptTag({ content: src })
  const client = await page.context().newCDPSession(page)
  await client.send('Performance.enable')
  const layouts = async () =>
    (await client.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount').value
  for (const count of [4, 16]) {
    for (const shape of ['plain', 'continuous']) {
      const length = await page.evaluate(
        ({ count, shape }) => {
          const { PanelStore, PanelWorkspace, split, stack, workspace } = window.Dex
          const ids = Array.from({ length: count }, (_, i) => 'p' + i)
          const tree = (ids, axis = 'x') => {
            if (ids.length === 1) return stack(...ids)
            const next = axis === 'x' ? 'y' : 'x'
            return split(
              axis,
              0.5,
              tree(ids.slice(0, ids.length / 2), next),
              tree(ids.slice(ids.length / 2), next),
            )
          }
          const store = new PanelStore(
            workspace(tree(ids)),
            Object.fromEntries(ids.map((id) => [id, {}])),
          )
          const root = document.createElement('main')
          document.body.replaceChildren(root)
          root.style.cssText = 'height:940px;width:1640px'
          const panels = Object.fromEntries(
            ids.map((id) => [
              id,
              {
                title: id,
                mount: (el) => {
                  el.textContent = 'Panel ' + id
                },
              },
            ]),
          )
          const style = (i) => ({
            defaults: {
              shape: { type: 'continuous', size: 24 },
              border: { width: 2, glow: 6 },
              header: { separator: { color: 'var(--dx-accent)' } },
              material: { type: 'glass', opacity: 0.55 + (i % 21) / 100, blur: 12 },
            },
            workspace: { header: { separator: { thickness: 2 } } },
          })
          const host = new PanelWorkspace(root, store, {
            panels,
            appearance: shape === 'plain' ? undefined : style(0),
          })
          const s = host.main
          const last = s.projection.dividers.at(-1).path
          const item = host.bodies.get(ids.at(-1))
          const header = root.querySelector('.dx-header')
          window.run = (mode, steps) => {
            const samples = []
            let width = 0
            for (let i = 0; i < steps; i++) {
              const start = performance.now()
              if (mode === 'style') host.setAppearance(style(i))
              else if (mode === 'select') host.select(ids[i % count])
              else {
                const cmd = {
                  type: 'resize',
                  window: 'main',
                  path: mode === 'outer' ? '' : last,
                  ratio: 0.39 + (i % 21) * 0.01,
                }
                s.position(s.layout(store.preview(cmd)))
              }
              width += item.getBoundingClientRect().width
              samples.push(performance.now() - start)
            }
            if (!width) throw Error('panel disappeared')
            if (mode === 'style' && !header.isConnected)
              throw Error('Changing opacity replaced a header with the same separator')
            return samples
          }
          window.finish = () => host.destroy()
          return s.projection.groups.length
        },
        { count, shape },
      )
      assert.equal(length, count)
      for (const mode of ['outer', 'inner', 'select', ...(shape === 'plain' ? [] : ['style'])]) {
        const steps = mode === 'inner' || mode === 'outer' ? 120 : 60
        await page.evaluate((mode) => window.run(mode, 14), mode)
        const start = await layouts()
        const samples = (await page.evaluate(([mode, n]) => window.run(mode, n), [mode, steps])).sort(
          (a, b) => a - b,
        )
        const passes = ((await layouts()) - start) / steps
        const ms = (n) => Number(n.toFixed(3))
        console.log(
          JSON.stringify({
            count,
            shape,
            mode,
            steps,
            passes: ms(passes),
            mean: ms(samples.reduce((a, b) => a + b) / steps),
            p50: ms(samples[steps / 2]),
            p95: ms(samples[Math.floor(steps * 0.95)]),
          }),
        )
      }
      await page.evaluate(() => window.finish())
    }
  }
} finally {
  await browser.close()
}

import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveAppearance, containsPoint } from '@dexagonal/panels-dom'

const group = {
  active: 'logs',
  tabs: ['logs', 'notes'],
  floating: false,
  rect: { x: 10, y: 15, w: 320, h: 128 },
}
test('header separators cascade independently from the tab bar and frame', () => {
  const separator = Object.freeze({ visible: false, thickness: 1, color: '#113355' })
  const style = resolveAppearance(
    {
      defaults: { header: { separator }, border: { width: 2 } },
      workspace: { header: { separator: { thickness: 3 } } },
      group: () => ({ header: { position: 'bottom' } }),
      panels: { logs: { header: { separator: { visible: true } } } },
    },
    group,
  )
  assert.deepEqual(style.header, {
    position: 'bottom',
    separator: { visible: true, thickness: 3, color: '#113355' },
  })
  assert.equal(style.border.width, 2)
  const resolved = resolveAppearance({ defaults: { header: { separator } } }, group)
  assert.notEqual(resolved.header.separator, separator)
  assert.deepEqual(resolved.header.separator, separator)
})

test('app, workspace, group and panel rules cascade by property without modifying input', () => {
  const base = Object.freeze({
    material: Object.freeze({ type: 'glass', opacity: 0.6 }),
    border: { width: 1 },
  })
  const style = resolveAppearance(
    {
      defaults: base,
      workspace: { material: { blur: 14 }, header: { position: 'bottom' } },
      group: (g) =>
        g.tabs.includes('notes') ? { material: { opacity: 0.4 }, border: { width: 0 } } : undefined,
      panels: { logs: { material: { blur: 0 }, dragHandle: { visible: false } } },
    },
    group,
  )
  assert.deepEqual(style.material, { type: 'glass', opacity: 0.4, blur: 0 })
  assert.equal(style.border.width, 0)
  assert.equal(style.header.position, 'bottom')
  assert.equal(style.dragHandle.visible, false)
  assert.equal(base.material.opacity, 0.6)
  assert.equal(
    resolveAppearance({ defaults: base, panels: { logs: { material: { type: 'solid' } } } }, group)
      .material.type,
    'solid',
  )
})
test('collapse fields compose by axis and by source panel without leaking into other strips', () => {
  const design = {
    defaults: { collapse: { click: 'none', hoverDelay: 480 } },
    workspace: { collapse: { hover: 'overlay' } },
    group: (g) => ({ collapse: { tabs: g.collapsed === 'x' ? 'icons' : 'both' } }),
    panels: { notes: { collapse: { hoverDelay: 0, click: 'expand' } } },
  }
  const side = { ...group, collapsed: 'x' }
  assert.deepEqual(resolveAppearance(design, side, 'notes').collapse, {
    tabs: 'icons',
    hover: 'overlay',
    hoverDelay: 0,
    click: 'expand',
  })
  assert.deepEqual(resolveAppearance(design, { ...group, collapsed: 'y' }, 'logs').collapse, {
    tabs: 'both',
    hover: 'overlay',
    hoverDelay: 480,
    click: 'none',
  })
})

test('shape coordinates use local pixels and reject cutouts at any size', () => {
  const cut = { type: 'chamfer', size: 24 },
    path = {
      type: 'polygon',
      points: [
        [0, 0],
        [1, 0],
        [0.5, 1],
      ],
    }
  assert.equal(containsPoint(cut, 2, 2, 200, 100), false)
  assert.equal(containsPoint(cut, 2, 25, 200, 100), true)
  assert.equal(containsPoint(path, 100, 92, 200, 100), true)
  assert.equal(containsPoint(path, 5, 92, 200, 100), false)
  assert.equal(containsPoint({ type: 'round', size: 40 }, 1, 1, 80, 90), false)
  assert.equal(containsPoint({ type: 'square' }, 0, 0, 20, 20), true)
  assert.equal(containsPoint(path, 5, 20, 0, 0), false)
})

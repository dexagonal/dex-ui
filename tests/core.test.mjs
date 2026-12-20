import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  workspace,
  stack,
  split,
  project,
  apply,
  tabs,
  share,
  hit,
  parseLayout,
  validate,
  PanelStore,
  PanelError,
} from '@dexagonal/panels'

const fixture = (name) =>
  JSON.parse(
    readFileSync(
      new URL('../crates/dex-panels/tests/fixtures/' + name + '.json', import.meta.url),
      'utf8',
    ),
  )
const { catalog, start, steps } = fixture('trace')
const viewport = { width: 997, height: 661, gap: 9 }
const frame = { x: 0.15, y: 0.24, w: 0.4, h: 0.5 }
const resize = { type: 'resize', window: 'main', path: '', ratio: 0.5 }
const refuses = (code) => (error) => error instanceof PanelError && error.code === code

test('replays Rust layouts, refusals and exact pixel geometry', () => {
  let layout = start
  const snapshots = fixture('expected')
  assert.equal(snapshots.length, steps.length)
  for (const [index, { command, error, order }] of steps.entries()) {
    const original = structuredClone(layout)
    if (error) {
      assert.throws(() => apply(layout, command, catalog), refuses(error))
      assert.deepEqual(layout, original)
    } else {
      layout = apply(layout, command, catalog)
      assert.equal(layout.windows.map((w) => tabs(w).join('')).join('/'), order)
    }
    assert.deepEqual(
      { layout, projection: project(layout, 'main', viewport, catalog) },
      snapshots[index],
      JSON.stringify(command),
    )
  }
})

test('drag, move, float, transfer and resize have independent policies', () => {
  const rules = { ...catalog, b: { drag: false, transfer: false, float: false, resize: false } }
  const move = { type: 'place', window: 'main', id: 'b', target: 'c', zone: 'right' }
  assert.throws(() => apply(start, { ...move, drag: true }, rules), refuses('dragDisabled'))
  assert.equal(apply(start, move, rules).focus, 'b')
  assert.throws(
    () => apply(start, { type: 'extract', id: 'b', window: 'two' }, rules),
    refuses('transferDisabled'),
  )
  assert.throws(() => apply(start, { type: 'float', id: 'b', frame }, rules), refuses('floatDisabled'))
  assert.throws(() => apply(start, resize, rules), refuses('resizeDisabled'))
  assert.equal(project(start, 'main', viewport, rules).dividers[0].enabled, false)
  rules.b.move = false
  assert.throws(() => apply(start, move, rules), refuses('locked'))
  assert.equal(apply(start, { type: 'focus', id: 'b' }, rules).focus, 'b')
  const floater = apply(start, { type: 'float', id: 'b', frame }, catalog)
  assert.throws(
    () => apply(floater, { type: 'float', id: 'b', frame: { ...frame, w: 0.25 } }, rules),
    refuses('target'),
  )
  assert.throws(
    () => apply(floater, { type: 'frame', id: 'b', frame: { ...frame, w: 0.25 } }, rules),
    refuses('resizeDisabled'),
  )
})

test('document validation rejects invalid snapshots and embedded content', () => {
  for (const bad of [
    { ...start, version: 2 },
    { ...start, focus: 'b' },
    { ...start, windows: [] },
    { ...start, draft: 'private' },
    workspace(stack('a', 'a')),
    workspace(stack('e')),
  ]) {
    assert.throws(() => parseLayout(JSON.stringify(bad), catalog), PanelError)
  }
  const cyclic = structuredClone(start)
  cyclic.windows[0].root.first = cyclic.windows[0].root
  assert.throws(() => validate(cyclic, catalog), refuses('invalid'))
  assert.throws(() => parseLayout('{', catalog), refuses('invalid'))
  assert.throws(() => project(start, 'main', { ...viewport, width: NaN }, catalog), refuses('invalid'))
  assert.deepEqual(parseLayout(JSON.stringify(start), catalog), start)
})

test('a gesture commits once, stale gestures cannot replace new work and policies reset history', () => {
  const store = new PanelStore(start, catalog, 2)
  const events = []
  const stop = store.subscribe((e) => events.push(e.reason))
  for (let i = 1; i <= 50; i++) store.preview({ ...resize, ratio: i / 100 })
  assert.equal(store.canUndo, false)
  assert.throws(() => {
    store.layout.focus = 'c'
  }, TypeError)
  assert.throws(() => {
    store.catalog.b.move = false
  }, TypeError)
  store.dispatch(resize)
  assert.throws(() => store.dispatch(resize, 0), refuses('stale'))
  store.dispatch({ type: 'focus', id: 'b' })
  store.history('undo')
  assert.deepEqual(store.layout, start)
  store.history('redo')
  assert.equal(store.layout.focus, 'b')
  store.history('undo')
  store.dispatch({ ...resize, ratio: 0.55 })
  assert.equal(store.canRedo, false)
  store.configure({ ...catalog, c: { resize: false } })
  assert.equal(store.canUndo, false)
  stop()
  assert.deepEqual(events, ['resize', 'focus', 'undo', 'redo', 'undo', 'resize', 'policy'])
})

test('switches to compact mode without modifying original shares and keeps floats reachable', () => {
  const doc = apply(start, { type: 'float', id: 'a', frame }, catalog)
  const wide = project(doc, 'main', viewport, catalog)
  const compact = project(doc, 'main', { ...viewport, width: 319 }, catalog)
  assert.equal(compact.compact, true)
  assert.equal(compact.groups[0].active, 'a')
  assert.deepEqual(compact.groups[0].tabs.sort(), ['a', 'b', 'c', 'd'])
  assert.deepEqual(project(doc, 'main', viewport, catalog), wide)
  const d = wide.dividers[0]
  assert.equal(share(d, d.span / 2 - d.offset + 2), 0.5)
  assert.equal(share(d, 9999), d.high / d.span)
  const r = wide.groups[0].rect
  assert.equal(hit(r, 10, 10), 'left')
  assert.equal(hit(r, r.w / 2, r.h / 2), 'stack')
  assert.equal(hit(r, -1, 20), null)
})

test('linked tracks constrain each other including inactive tab permissions', () => {
  const root = split(
    'y',
    0.5,
    split('x', 0.5, stack('a'), stack('b'), 'grid'),
    split('x', 0.5, stack('c'), stack('d'), 'grid'),
  )
  const source = workspace(root)
  const c = { ...catalog, c: { minWidth: 360 } }
  const d = project(source, 'main', viewport, c).dividers
  assert.equal(d[1].low, 360)
  const command = { ...resize, path: '0', ratio: 0.45 }
  const next = apply(source, command, c)
  assert.equal(next.windows[0].root.second.ratio, 0.45)
  assert.throws(() => apply(source, command, { ...c, d: { resize: false } }), refuses('resizeDisabled'))
})

test('50 window round trips and an unexpected close rehome each view exactly once', () => {
  const store = new PanelStore(start, catalog)
  for (let i = 0; i < 50; i++) {
    store.dispatch({ type: 'extract', id: 'a', window: 'second' })
    store.dispatch({ type: 'place', id: 'b', window: 'second', target: 'a', zone: 'bottom', drag: true })
    store.dispatch({ type: 'place', id: 'a', window: 'main', zone: 'stack', drag: true })
    store.dispatch({ type: 'recover', window: 'second' })
    assert.equal(store.layout.windows.length, 1)
    assert.deepEqual(tabs(store.layout.windows[0]).sort(), ['a', 'b', 'c', 'd'])
    assert.equal(store.canUndo, false)
  }
  store.dispatch({ type: 'extract', id: 'a', window: 'two' })
  store.configure({ ...catalog, a: { move: false, transfer: false } })
  assert.throws(() => store.dispatch({ type: 'gather' }), refuses('locked'))
  store.dispatch({ type: 'recover', window: 'two' })
  assert.throws(() => store.dispatch({ type: 'recover', window: 'two' }), refuses('unknownWindow'))
})

test('gather recovers more trees than the maximum depth without losing focus', () => {
  const keys = Array.from({ length: 64 }, (_, i) => 'p' + i)
  const c = Object.fromEntries(keys.map((id) => [id, {}]))
  const s = {
    version: 1,
    focus: 'p1',
    windows: keys.map((id, i) => ({ id: i ? id : 'main', root: stack(id), floats: [] })),
  }
  const after = apply(s, { type: 'gather' }, c)
  assert.deepEqual(tabs(after.windows[0]), keys)
  assert.equal(after.focus, 'p1')
  validate(after, c)
})

test('linked offsets follow the tightest minimum from first projection', () => {
  const row = (a, b) => split('x', 0.3, stack(a), stack(b), 'grid')
  const layout = workspace(split('y', 0.5, row('a', 'b'), row('c', 'd')))
  const p = project(layout, 'main', viewport, { ...catalog, c: { minWidth: 360 } })
  assert.equal(p.dividers[1].offset, 360)
  assert.equal(p.dividers[2].offset, 360)
  assert.equal(layout.windows[0].root.first.ratio, 0.3)
})

test('unlinked dividers align across different parent origins and respect minima', () => {
  const root = split(
    'y',
    0.5,
    split('x', 0.615, stack('a'), stack('b')),
    split('x', 0.24, stack('c'), split('x', 0.65, stack('d'), stack('e'))),
  )
  const rules = { a: {}, b: {}, c: {}, d: {}, e: {} }
  const doc = workspace(root)
  const frame = { width: 1010, height: 800, gap: 10 }
  const { dividers } = project(doc, 'main', frame, rules)
  const target = dividers.find((d) => d.path === '0')
  const d = dividers.find((d) => d.path === '11')
  const delta = target.rect.x - d.rect.x
  const ratio = share(d, delta + 3, dividers)
  const next = apply(doc, { type: 'resize', window: 'main', path: d.path, ratio }, rules)
  const after = project(next, 'main', frame, rules)
  assert.equal(after.dividers.find((v) => v.path === '11').rect.x, target.rect.x)
  assert.notEqual(share(d, delta - 6, dividers), ratio)
  assert.equal(share(d, 1e4, dividers), d.high / d.span)
  assert.equal(share(d, -1e4, dividers), d.low / d.span)
})

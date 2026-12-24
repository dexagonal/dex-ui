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
const trace = fixture('trace')
const { catalog, start } = trace
const viewport = { width: 997, height: 661, gap: 9 }
const frame = { x: 0.15, y: 0.24, w: 0.4, h: 0.5 }
const resize = { type: 'resize', window: 'main', path: '', ratio: 0.5 }
const refuses = (code) => (error) => error instanceof PanelError && error.code === code

function compareTrace({ start, catalog, steps }, snapshots) {
  let layout = start
  assert.equal(snapshots.length, steps.length)
  for (const [index, { command, error, order, focus }] of steps.entries()) {
    const original = structuredClone(layout)
    if (error) {
      assert.throws(() => apply(layout, command, catalog), refuses(error))
      assert.deepEqual(layout, original)
    } else {
      layout = apply(layout, command, catalog)
      if (focus !== undefined) assert.equal(layout.focus, focus)
      if (order !== undefined) assert.equal(layout.windows.map((w) => tabs(w).join('')).join('/'), order)
    }
    assert.deepEqual(
      { layout, projection: project(layout, 'main', viewport, catalog) },
      snapshots[index],
      JSON.stringify(command),
    )
  }
}

test('replays Rust layouts, refusals and exact pixel geometry', () => {
  compareTrace(trace, fixture('expected'))
})

test('collapsing nested tab groups matches Rust commands and pixel geometry', () => {
  compareTrace(fixture('collapse'), fixture('collapse-expected'))
})

test('a saved strip restores its selection and ratio, with history and narrow viewports', () => {
  const { start, catalog } = fixture('collapse')
  const store = new PanelStore(start, catalog)
  store.collapse('c')
  const saved = parseLayout(JSON.stringify(store.layout), catalog)
  const right = (width) => project(saved, 'main', { ...viewport, width }, catalog)
  assert.equal(right(600).groups.at(-1).rect.w, 44)
  assert.equal(right(600).groups[0].rect.w, 547)
  assert.equal(right(210).compact, true)
  assert.deepEqual(right(210).groups[0].tabs, ['a', 'b', 'c', 'd'])
  const fresh = new PanelStore(saved, catalog)
  fresh.expand('c')
  assert.equal(fresh.layout.focus, 'd')
  assert.equal(fresh.layout.windows[0].root.ratio, 0.62)
  const fit = project(fresh.layout, 'main', { ...viewport, width: 360 }, catalog)
  assert.equal(fit.groups.at(-1).rect.w, 168)
  fresh.history('undo')
  assert.deepEqual(fresh.layout, saved)
  fresh.history('redo')
  assert.equal(fresh.layout.windows[0].root.collapsed, undefined)
  store.expand('c', true)
  assert.equal(store.layout.focus, 'c')
  store.history('undo')
  assert.deepEqual(store.layout, saved)
  store.history('undo')
  assert.deepEqual(store.layout, start)
  for (const collapsed of ['left', 'first', true]) {
    const invalid = structuredClone(start)
    invalid.windows[0].root.collapsed = collapsed
    assert.throws(() => parseLayout(JSON.stringify(invalid), catalog), refuses('invalid'))
  }
})

test('all four strips preview inside their sibling and restore the original split', () => {
  const rules = { a: {}, b: {}, c: {} }
  for (const axis of ['x', 'y']) {
    const length = axis === 'x' ? 'w' : 'h'
    for (const id of ['a', 'b']) {
      const store = new PanelStore(workspace(split(axis, 0.39, stack('a'), stack('b', 'c'))), rules)
      const scene = (v = viewport) => project(store.layout, 'main', v, rules)
      const groups = scene().groups
      store.collapse(id)
      for (const projection of [scene(), scene({ width: 235, height: 191, gap: 9 })]) {
        const rail = projection.groups.find((g) => g.collapsed)
        const other = projection.groups.find((g) => !g.collapsed)
        assert.equal(rail.collapsed, axis)
        assert.equal(rail.rect[length], 44)
        const overlay = rail.overlay
        assert.ok(overlay[length] > 0)
        for (const [pos, dim] of [
          ['x', 'w'],
          ['y', 'h'],
        ]) {
          assert.ok(overlay[pos] >= other.rect[pos])
          assert.ok(overlay[pos] + overlay[dim] <= other.rect[pos] + other.rect[dim])
        }
        if (id === 'a') assert.equal(overlay[axis], other.rect[axis])
        else assert.equal(overlay[axis] + overlay[length], other.rect[axis] + other.rect[length])
      }
      store.expand(id)
      assert.deepEqual(scene().groups, groups)
    }
  }
})

test('a later policy lock allows recovery and blocks another collapse from either side', () => {
  const store = new PanelStore(workspace(split('x', 0.6, stack('a'), stack('b', 'c'))), {
    a: {},
    b: {},
    c: {},
  })
  store.collapse('c')
  const rules = { a: {}, b: {}, c: { resize: false } }
  store.configure(rules)
  const projection = project(store.layout, 'main', viewport, rules)
  assert.equal(projection.dividers[0].toggle, 'b')
  store.expand('c')
  assert.equal(store.layout.focus, 'b')
  for (const id of ['a', 'b', 'c']) assert.throws(() => store.collapse(id), refuses('resizeDisabled'))
  assert.ok(project(store.layout, 'main', viewport, rules).groups.every((g) => !g.collapsible))
})

test('docked groups respect fixed sizes and linked dividers retain their expanded ratio', () => {
  const row = (a, b) => split('x', 0.34, stack(a), stack(b), 'column')
  const layout = workspace(split('y', 0.5, row('a', 'b'), row('c', 'd')))
  const rules = { a: {}, b: {}, c: {}, d: {} }
  const store = new PanelStore(layout, rules)
  store.collapse('a')
  const scene = project(store.layout, 'main', viewport, rules)
  assert.equal(scene.dividers[1].enabled, false)
  assert.equal(scene.dividers[1].toggle, 'a')
  assert.equal(scene.dividers[2].enabled, true)
  assert.equal(scene.groups[0].rect.w, 44)
  store.dispatch({ ...resize, path: '1', ratio: 0.6 })
  store.expand('a')
  assert.equal(store.layout.windows[0].root.first.ratio, 0.6)
  const fixed = { ...rules, b: { resize: false } }
  store.configure(fixed)
  assert.throws(() => store.collapse('a'), refuses('resizeDisabled'))
  const only = new PanelStore(workspace(stack('a')), { a: {} })
  assert.throws(() => only.collapse('a'), refuses('target'))
})

test('a locked collapsed row disables linked resizing without blocking expansion', () => {
  const row = (a, b) => split('x', 0.3, stack(a), stack(b), 'grid')
  const initial = workspace(split('y', 0.5, row('a', 'b'), row('c', 'd')))
  const rules = { a: {}, b: {}, c: { minWidth: 360 }, d: {} }
  const store = new PanelStore(initial, rules)
  store.collapse('a')
  const locked = { ...rules, b: { resize: false } }
  store.configure(locked)
  const [, folded, peer] = project(store.layout, 'main', viewport, locked).dividers
  assert.equal(folded.offset, 44)
  assert.equal(folded.toggle, 'a')
  assert.equal(peer.enabled, false)
  assert.equal(peer.toggle, undefined)
  assert.equal(peer.offset, 360)
  assert.throws(() => store.dispatch({ ...resize, path: '1' }), refuses('resizeDisabled'))
  store.expand('a')
  assert.equal(project(store.layout, 'main', viewport, locked).dividers[1].offset, 360)
})

test('split and clone views share Rust placements, identity, permissions and projections', () => {
  compareTrace(fixture('copies'), fixture('copies-expected'))
})

test('copies avoid ID collisions and deep edits are atomic, reversible and bounded', () => {
  const name = 'x'.repeat(96)
  const reserved = 'x'.repeat(92) + '.2'
  const rules = { [name]: { split: true, clone: true }, [reserved]: {} }
  const store = new PanelStore(workspace(stack(name, reserved)), rules)
  const origins = []
  store.subscribe(({ copiedFrom }) => {
    if (copiedFrom) origins.push(copiedFrom)
  })
  const next = store.split(name, 'x')
  assert.notEqual(next, reserved)
  for (let i = 1; i < 32; i++) store.split(store.layout.focus, i % 2 ? 'y' : 'x')
  const deepest = store.layout.focus
  assert.equal(store.source(deepest), name)
  assert.equal(store.policy(deepest), store.catalog[name])
  assert.equal(origins[1], next)
  const unchanged = store.layout
  assert.throws(() => store.split(deepest, 'x'), refuses('invalid'))
  assert.equal(store.layout, unchanged)
  const extra = store.clone(deepest)
  assert.equal(store.source(extra), name)
  store.closeCopy(extra)
  assert.deepEqual(store.layout, unchanged)
  store.history('undo')
  assert.equal(store.layout.focus, extra)
  store.history('redo')
  assert.deepEqual(store.layout, unchanged)
  assert.deepEqual(parseLayout(JSON.stringify(unchanged), rules), unchanged)
})

test('restoring copies checks new grants and prevents changing a live view’s source', () => {
  const base = workspace(stack('a', 'b'))
  const rules = { a: { clone: true, split: true }, b: { clone: true } }
  const store = new PanelStore(base, rules)
  const extra = store.clone('a')
  const saved = store.layout
  const impostor = structuredClone(saved)
  impostor.copies[extra].source = 'b'
  assert.throws(() => store.dispatch({ type: 'restore', layout: impostor }), refuses('invalid'))
  for (const copy of [
    { source: extra, kind: 'clone' },
    { source: 'missing', kind: 'clone' },
    { source: 'a', kind: 'unknown' },
    { source: 'a', kind: 'clone', policy: { clone: true } },
  ]) {
    const invalid = { ...saved, copies: { [extra]: copy } }
    assert.throws(() => new PanelStore(invalid, rules), PanelError)
  }
  store.configure({ a: { split: true, move: false }, b: rules.b })
  assert.equal(store.policy(extra).move, false)
  assert.throws(() => store.clone(extra), refuses('cloneDisabled'))
  assert.equal(store.canUndo, false)
  store.closeCopy(extra)
  assert.deepEqual(store.layout, base)
  assert.throws(() => store.dispatch({ type: 'restore', layout: saved }), refuses('cloneDisabled'))
  assert.throws(() => parseLayout(JSON.stringify(saved), store.catalog), refuses('cloneDisabled'))
  store.configure(rules)
  assert.equal(store.split('a', 'y'), extra)
  store.dispatch({ type: 'restore', layout: saved })
  assert.deepEqual(store.layout, saved)
})

test('a lone copy in another window can close and refocus its floating source', () => {
  const store = new PanelStore(workspace(stack('a', 'b')), { a: { split: true, clone: true }, b: {} })
  const id = store.clone('a')
  store.dispatch({ type: 'extract', id, window: 'other' })
  store.dispatch({ type: 'float', id: 'a', frame })
  store.dispatch({ type: 'float', id: 'b', frame })
  assert.throws(() => store.split('a', 'x'), refuses('target'))
  assert.throws(() => store.clone('a'), refuses('target'))
  store.dispatch({ type: 'focus', id })
  store.closeCopy(id)
  assert.equal(store.layout.focus, 'a')
  assert.equal(store.layout.windows.length, 1)
  assert.equal(store.layout.windows[0].floats.at(-1).id, 'a')
  assert.equal(store.layout.copies, undefined)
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

import {
  check,
  owner,
  surface,
  groups,
  nodeAt,
  walk,
  resizable,
  stack,
  tabs,
  type Catalog,
  type Layout,
  type Command,
  type Policy,
} from './model.js'
import { validate } from './validate.js'
import { absorb, remove, insert } from './edit.js'

function allow(p: Policy, drag: boolean, transfer: boolean) {
  check(p.move !== false, 'locked')
  check(!drag || p.drag !== false, 'dragDisabled')
  check(!transfer || p.transfer !== false, 'transferDisabled')
}

const compareKeys = [
  'id',
  'root',
  'floats',
  'kind',
  'axis',
  'ratio',
  'link',
  'first',
  'second',
  'active',
  'tabs',
  'frame',
  'x',
  'y',
  'w',
  'h',
]
function restore(s: Layout, layout: Layout, c: Catalog) {
  validate(layout, c)
  for (const [id, p] of Object.entries(c)) {
    const old = owner(s, id),
      next = owner(layout, id)
    if (old.id !== next.id) allow(p, false, true)
    if (
      (p.move === false || p.resize === false) &&
      JSON.stringify(old, compareKeys) !== JSON.stringify(next, compareKeys)
    ) {
      check(p.move !== false, 'locked')
      check(false, 'resizeDisabled')
    }
    if (
      p.float === false &&
      next.floats.some((f) => f.id === id) &&
      !old.floats.some((f) => f.id === id)
    )
      check(false, 'floatDisabled')
  }
  return structuredClone(layout)
}

function execute(s: Layout, cmd: Command, c: Catalog) {
  const take = (id: string, dest: string, drag = false) => {
    const w = owner(s, id)
    allow(c[id]!, drag, w.id !== dest)
    remove(w, id)
    s.focus = id
  }
  switch (cmd.type) {
    case 'focus': {
      const w = owner(s, cmd.id)
      const g = groups(w.root).find((g) => g.tabs.includes(cmd.id))
      if (g) g.active = cmd.id
      else
        w.floats.push(
          ...w.floats.splice(
            w.floats.findIndex((f) => f.id === cmd.id),
            1,
          ),
        )
      s.focus = cmd.id
      break
    }
    case 'place':
      check(['left', 'right', 'top', 'bottom', 'stack', 'before', 'after'].includes(cmd.zone))
      take(cmd.id, cmd.window, cmd.drag)
      insert(surface(s, cmd.window), cmd.id, cmd.target, cmd.zone)
      break
    case 'float': {
      const w = owner(s, cmd.id)
      check(!w.floats.some((f) => f.id === cmd.id), 'target')
      take(cmd.id, w.id, cmd.drag)
      check(c[cmd.id]?.float !== false, 'floatDisabled')
      w.floats.push({ id: cmd.id, frame: { ...cmd.frame } })
      break
    }
    case 'frame': {
      const w = s.windows.find((w) => w.floats.some((f) => f.id === cmd.id))
      check(w, 'target')
      const f = w.floats.find((f) => f.id === cmd.id)!
      const p = c[cmd.id]!
      if (cmd.frame.x !== f.frame.x || cmd.frame.y !== f.frame.y) allow(p, cmd.drag ?? false, false)
      if (cmd.frame.w !== f.frame.w || cmd.frame.h !== f.frame.h)
        check(p.resize !== false, 'resizeDisabled')
      f.frame = { ...cmd.frame }
      execute(s, { type: 'focus', id: cmd.id }, c)
      break
    }
    case 'extract':
      check(!s.windows.some((w) => w.id === cmd.window), 'duplicate')
      take(cmd.id, cmd.window)
      s.windows.push({ id: cmd.window, root: stack(cmd.id), floats: [] })
      break
    case 'resize': {
      const tree = surface(s, cmd.window).root
      const n = nodeAt(tree, cmd.path)
      check(n?.kind === 'split', 'target')
      walk(tree, (t) => {
        if (t.kind === 'split' && (n === t || (n.link && n.link === t.link))) {
          check(resizable(t, c), 'resizeDisabled')
          t.ratio = cmd.ratio
        }
      })
      break
    }
    case 'gather':
      for (const other of s.windows.splice(1)) {
        for (const id of tabs(other)) allow(c[id]!, false, true)
        absorb(s.windows[0]!, other, s.focus)
      }
      break
    case 'recover': {
      const other = surface(s, cmd.window)
      check(other.id !== 'main', 'target')
      s.windows.splice(s.windows.indexOf(other), 1)
      absorb(s.windows[0]!, other, s.focus)
      break
    }
    case 'restore':
      return restore(s, cmd.layout, c)
    default:
      check(false)
  }
  s.windows = s.windows.filter((w) => w.id === 'main' || w.root || w.floats.length)
  return s
}

/** Commands change a copy. Invalid input, stale targets and policy errors never mutate the original. */
export function apply(layout: Layout, cmd: Command, catalog: Catalog): Layout {
  validate(layout, catalog)
  const next = execute(structuredClone(layout), cmd, catalog)
  validate(next, catalog)
  return next
}

import {
  check,
  sourceId,
  owner,
  surface,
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
import { validate, checkAddedCopies } from './validate.js'
import { addCopy, closeCopy, viewPolicies } from './copies.js'
import { absorb, remove, insert, focus, parentSplit } from './edit.js'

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
  'collapsed',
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
  checkAddedCopies(layout, c, s)
  for (const id of layout.windows.flatMap(tabs)) {
    const source = sourceId(layout, id),
      p = c[source]!
    const old = owner(s, source !== id && sourceId(s, id) === id ? source : id),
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

function execute(s: Layout, cmd: Command, catalog: Catalog) {
  const c = viewPolicies(s, catalog)
  const take = (id: string, dest: string, drag = false) => {
    const w = owner(s, id)
    allow(c[id]!, drag, w.id !== dest)
    remove(w, id)
    s.focus = id
  }
  switch (cmd.type) {
    case 'collapse':
    case 'expand': {
      const parent = parentSplit(owner(s, cmd.id).root, cmd.id)
      check(parent, 'target')
      const [split, side] = parent
      const group = split[side]
      check(group.kind === 'stack', 'target')
      if (cmd.type === 'collapse') {
        check(!split.collapsed, 'target')
        check(resizable(split, c), 'resizeDisabled')
        split.collapsed = side
      } else {
        check(split.collapsed === side, 'target')
        delete split.collapsed
        if (cmd.select) group.active = cmd.id
      }
      s.focus = group.active
      break
    }
    case 'split':
    case 'clone':
      addCopy(s, cmd, c)
      break
    case 'closeCopy':
      closeCopy(s, cmd.id)
      break
    case 'focus':
      focus(s, cmd.id)
      break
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
      execute(s, { type: 'focus', id: cmd.id }, catalog)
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
      check(!n.collapsed, 'resizeDisabled')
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
      return restore(s, cmd.layout, catalog)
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

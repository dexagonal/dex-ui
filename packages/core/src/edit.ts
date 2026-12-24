import {
  check,
  groups,
  owner,
  split,
  type Layout,
  stack,
  walk,
  type Node,
  type Split,
  type Surface,
  type Zone,
} from './model.js'

/** Find the immediate split, never an ancestor that also contains another group. */
export function parentSplit(root: Node | null, id: string): [Split, 'first' | 'second'] | undefined {
  if (root?.kind !== 'split') return
  for (const side of ['first', 'second'] as const) {
    const node = root[side]
    if (node.kind === 'stack' && node.tabs.includes(id)) return [root, side]
  }
  return parentSplit(root.first, id) ?? parentSplit(root.second, id)
}

export function focus(s: Layout, id: string) {
  const w = owner(s, id)
  const g = groups(w.root).find((g) => g.tabs.includes(id))
  if (g) g.active = id
  else
    w.floats.push(
      ...w.floats.splice(
        w.floats.findIndex((f) => f.id === id),
        1,
      ),
    )
  s.focus = id
}

function cut(n: Node | null, id: string): Node | null {
  if (!n) return null
  if (n.kind === 'stack') {
    const i = n.tabs.indexOf(id)
    if (i >= 0) n.tabs.splice(i, 1)
    if (!n.tabs.length) return null
    if (n.active === id) n.active = n.tabs[Math.min(i, n.tabs.length - 1)]!
    return n
  }
  const a = cut(n.first, id),
    b = cut(n.second, id)
  if (!a || !b) return a ?? b
  n.first = a
  n.second = b
  return n
}
export function remove(w: Surface, id: string) {
  w.root = cut(w.root, id)
  w.floats = w.floats.filter((f) => f.id !== id)
}
export function insert(w: Surface, id: string, target: string | null | undefined, zone: Zone) {
  const list = groups(w.root)
  const group = target == null ? list[0] : list.find((g) => g.tabs.includes(target))
  if (target != null) check(group, 'target')
  if (zone === 'after' || zone === 'before') check(target != null, 'target')
  if (!w.root) {
    w.root = stack(id)
    return
  }
  // Inserting into a strip should reveal the new view, even when it splits the group.
  if (group && (target != null || zone === 'stack')) {
    const parent = parentSplit(w.root, group.active)
    if (parent && parent[0].collapsed === parent[1]) delete parent[0].collapsed
  }
  if (zone === 'stack' || zone === 'before' || zone === 'after') {
    check(group, 'target')
    group.tabs.splice(
      zone === 'stack' ? group.tabs.length : group.tabs.indexOf(target!) + Number(zone === 'after'),
      0,
      id,
    )
    group.active = id
    return
  }
  const sibling = target == null ? w.root : group
  check(sibling, 'target')
  const nest = (n: Node): Node => {
    if (n === sibling) {
      const axis = zone === 'top' || zone === 'bottom' ? 'y' : 'x'
      return zone === 'left' || zone === 'top'
        ? split(axis, 0.5, stack(id), n)
        : split(axis, 0.5, n, stack(id))
    }
    if (n.kind === 'split') {
      n.first = nest(n.first)
      n.second = nest(n.second)
    }
    return n
  }
  w.root = nest(w.root)
}
function trimDepth(n: Node, focus: string, depth = 0): Node {
  if (n.kind === 'stack') return n
  if (depth >= 32) {
    const folded = stack(...groups(n).flatMap((g) => g.tabs))
    if (folded.tabs.includes(focus)) folded.active = focus
    return folded
  }
  n.first = trimDepth(n.first, focus, depth + 1)
  n.second = trimDepth(n.second, focus, depth + 1)
  return n
}
export function absorb(main: Surface, other: Surface, focus: string) {
  if (other.root) {
    walk(other.root, (n) => {
      if (n.kind === 'split') delete n.link
    })
    main.root = main.root ? trimDepth(split('x', 0.5, main.root, other.root), focus) : other.root
  }
  main.floats.push(...other.floats)
}

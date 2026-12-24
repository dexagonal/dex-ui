export type Axis = 'x' | 'y'
export type Zone = 'before' | 'after' | 'stack' | 'left' | 'right' | 'top' | 'bottom'
export interface Stack {
  kind: 'stack'
  tabs: string[]
  active: string
}
export interface Split {
  kind: 'split'
  axis: Axis
  ratio: number
  first: Node
  second: Node
  link?: string
  /** The ratio always describes the expanded split. Only a direct tab group can collapse. */
  collapsed?: 'first' | 'second'
}
export type Node = Split | Stack
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface Floating {
  id: string
  frame: Rect
}
export interface Surface {
  id: string
  root: Node | null
  floats: Floating[]
}
export interface Layout {
  version: 1
  focus: string
  windows: Surface[]
  /** Extra views only. Their source is always a registered panel. */
  copies?: Record<string, { source: string; kind: 'split' | 'clone' }>
}
export interface Policy {
  minWidth?: number
  minHeight?: number
  move?: boolean
  drag?: boolean
  resize?: boolean
  float?: boolean
  /** Opt in to opening another view in a new pane. */
  split?: boolean
  /** Opt in to opening another view as a tab. */
  clone?: boolean
  transfer?: boolean
}
export type Catalog = Readonly<Record<string, Policy>>
export type Command =
  | { type: 'collapse'; id: string }
  | { type: 'expand'; id: string; select?: boolean }
  | { type: 'split'; id: string; axis: Axis }
  | { type: 'clone'; id: string }
  | { type: 'closeCopy'; id: string }
  | { type: 'focus'; id: string }
  | { type: 'place'; id: string; window: string; target?: string | null; zone: Zone; drag?: boolean }
  | { type: 'float' | 'frame'; id: string; frame: Rect; drag?: boolean }
  | { type: 'extract'; id: string; window: string }
  | { type: 'resize'; window: string; path: string; ratio: number }
  | { type: 'gather' }
  | { type: 'recover'; window: string }
  | { type: 'restore'; layout: Layout }

export type Failure =
  | 'version'
  | 'invalid'
  | 'duplicate'
  | 'missing'
  | 'unknownPanel'
  | 'unknownWindow'
  | 'target'
  | 'locked'
  | 'dragDisabled'
  | 'resizeDisabled'
  | 'transferDisabled'
  | 'floatDisabled'
  | 'splitDisabled'
  | 'cloneDisabled'
  | 'stale'

export class PanelError extends Error {
  constructor(readonly code: Failure) {
    super(code)
    this.name = 'PanelError'
  }
}
export function check(value: unknown, code: Failure = 'invalid'): asserts value {
  if (!value) throw new PanelError(code)
}

export function stack(...tabs: string[]): Stack {
  const active = tabs[0]
  check(active)
  return { kind: 'stack', tabs, active }
}
export function sourceId(layout: Layout, id: string) {
  const views = layout.copies
  return views && Object.hasOwn(views, id) ? views[id]!.source : id
}
export function split(axis: Axis, ratio: number, first: Node, second: Node, link?: string): Split {
  return { kind: 'split', axis, ratio, first, second, ...(link ? { link } : {}) }
}
export function workspace(root: Node, focus?: string): Layout {
  let left = root
  while (left.kind === 'split') left = left.first
  return { version: 1, focus: focus ?? left.active, windows: [{ id: 'main', root, floats: [] }] }
}
export function walk(n: Node | null, visit: (node: Node, path: string) => void, path = '') {
  if (!n) return
  visit(n, path)
  if (n.kind === 'split') {
    walk(n.first, visit, path + '0')
    walk(n.second, visit, path + '1')
  }
}
export function groups(n: Node | null): Stack[] {
  const list: Stack[] = []
  walk(n, (t) => {
    if (t.kind === 'stack') list.push(t)
  })
  return list
}
export function tabs(w: Surface): string[] {
  return [...groups(w.root).flatMap((n) => n.tabs), ...w.floats.map((f) => f.id)]
}
export function surface(s: Layout, window: string): Surface {
  const found = s.windows.find((w) => w.id === window)
  check(found, 'unknownWindow')
  return found
}
export function owner(s: Layout, id: string): Surface {
  const found = s.windows.find((w) => tabs(w).includes(id))
  check(found, 'unknownPanel')
  return found
}
export function nodeAt(root: Node | null, path: string): Node | null {
  let n = root
  for (const c of path) {
    if (n?.kind !== 'split' || (c !== '0' && c !== '1')) return null
    n = c === '0' ? n.first : n.second
  }
  return n
}
export function resizable(n: Node, c: Catalog): boolean {
  return n.kind === 'split'
    ? resizable(n.first, c) && resizable(n.second, c)
    : n.tabs.every((t) => c[t]?.resize !== false)
}

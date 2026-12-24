import {
  check,
  surface,
  tabs,
  groups,
  resizable,
  walk,
  type Axis,
  type Catalog,
  type Node,
  type Layout,
  type Rect,
  type Zone,
} from './model.js'
import { validate } from './validate.js'
import { viewPolicies } from './copies.js'

export interface Viewport {
  width: number
  height: number
  gap: number
  compact?: boolean
}
export interface Group {
  rect: Rect
  tabs: string[]
  active: string
  floating: boolean
  /** x takes a fixed width (vertical strip), y a fixed height (horizontal strip). */
  collapsed?: Axis
  collapsible?: boolean
  /** Bounds available for a live preview next to a collapsed group. */
  overlay?: Rect
}
export interface Divider {
  rect: Rect
  axis: Axis
  path: string
  span: number
  offset: number
  low: number
  high: number
  enabled: boolean
  link?: string
  /** Active tab of the adjacent group toggled by double-click or double-tap. */
  toggle?: string
}
export interface Projection {
  compact: boolean
  groups: Group[]
  dividers: Divider[]
}

export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, hi))
/** Compare parallel gutters in surface coordinates, even inside differently sized parents. */
export function share(d: Divider, delta: number, peers: readonly Divider[] = []) {
  const n = clamp(d.offset + delta, d.low, d.high)
  let best = n
  let distance = Infinity
  function consider(position: number) {
    const diff = Math.abs(n - position)
    if (diff <= 5 && diff < distance && position >= d.low && position <= d.high) {
      best = position
      distance = diff
    }
  }
  for (const other of peers) {
    if (other.axis !== d.axis || (d.link && other.link === d.link)) continue
    if (other.path.startsWith(d.path) || d.path.startsWith(other.path)) continue
    consider(other.rect[d.axis] - d.rect[d.axis] + d.offset)
  }
  for (const f of [0.5, 1 / 3, 2 / 3]) consider(d.span * f)
  return best / d.span
}
export function hit(r: Rect, x: number, y: number): Zone | null {
  const u = (x - r.x) / r.w,
    v = (y - r.y) / r.h
  if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return null
  return u < 0.24 ? 'left' : u > 0.76 ? 'right' : v < 0.25 ? 'top' : v > 0.75 ? 'bottom' : 'stack'
}

const strip = 44

function min(n: Node, axis: Axis, c: Catalog, gap: number): number {
  if (n.kind === 'stack')
    return Math.max(
      ...n.tabs.map((t) => (axis === 'x' ? (c[t]?.minWidth ?? 168) : (c[t]?.minHeight ?? 120))),
    )
  const rail = axis === n.axis ? strip : 2 * strip
  const a = n.collapsed === 'first' ? rail : min(n.first, axis, c, gap),
    b = n.collapsed === 'second' ? rail : min(n.second, axis, c, gap)
  return n.axis === axis ? a + b + gap : Math.max(a, b)
}

function arrange(
  n: Node,
  p: Projection,
  c: Catalog,
  r: Rect,
  path: string,
  gap: number,
  locked: Set<string>,
) {
  if (n.kind === 'stack') {
    p.groups.push({ rect: r, tabs: [...n.tabs], active: n.active, floating: false })
    return
  }
  const { axis, first, second, ratio, link, collapsed } = n
  const dim = axis === 'x' ? 'w' : 'h'
  const span = r[dim] - gap
  const fixed = collapsed && (collapsed === 'first' ? strip : span - strip)
  const low = fixed ?? min(first, axis, c, gap)
  const high = fixed ?? Math.max(low, span - min(second, axis, c, gap))
  const offset = clamp(Math.round(span * ratio), low, high)
  const rect = { ...r, [axis]: r[axis] + offset, [dim]: gap }
  const enabled = !collapsed && resizable(n, c)
  // A folded track keeps its linked ratio, but its fixed strip must not clamp its peers.
  if (collapsed && link && !resizable(n, c)) locked.add(link)
  const a = first.kind === 'stack' && first.active
  const b = second.kind === 'stack' && second.active
  const toggle = collapsed
    ? collapsed === 'first'
      ? a
      : b
    : enabled && (a && b ? (offset < span / 2 ? a : b) : a || b)
  p.dividers.push({
    rect,
    axis,
    path,
    span,
    offset,
    low,
    high,
    enabled,
    ...(toggle ? { toggle } : {}),
    ...(link && !collapsed ? { link } : {}),
  })
  for (const side of ['first', 'second'] as const) {
    const leading = side === 'first'
    const child = n[side]
    const frame = leading
      ? { ...r, [dim]: offset }
      : { ...r, [axis]: r[axis] + offset + gap, [dim]: span - offset }
    arrange(child, p, c, frame, path + (leading ? '0' : '1'), gap, locked)
    if (child.kind !== 'stack') continue
    const group = p.groups.at(-1)!
    if (enabled) group.collapsible = true
    if (side === collapsed) {
      const desired = Math.round(span * ratio)
      const size = Math.min(
        span - strip,
        Math.max(min(child, axis, c, gap), leading ? desired : span - desired),
      )
      group.collapsed = axis
      group.overlay = { ...r, [axis]: r[axis] + (leading ? strip + gap : offset - size), [dim]: size }
    }
  }
}
function synchronize(dividers: Divider[], locked: Set<string>) {
  const clamps = new Map<string, number>()
  const linked = dividers.filter((d) => d.link).map((d) => ({ ...d }))
  for (const d of dividers) {
    if (!d.link) continue
    if (locked.has(d.link)) d.enabled = false
    for (const other of linked) {
      if (other.link !== d.link) continue
      d.enabled &&= other.enabled
      d.low = Math.max(d.low, (other.low / other.span) * d.span)
      d.high = Math.min(d.high, (other.high / other.span) * d.span)
    }
    if (d.low > d.high) {
      d.enabled = false
      d.high = d.low
    } else if (d.offset < d.low || d.offset > d.high)
      clamps.set(d.link, clamp(d.offset, d.low, d.high) / d.span)
    if (!d.enabled) delete d.toggle
  }
  return clamps
}

export function project(s: Layout, window: string, v: Viewport, c: Catalog): Projection {
  validate(s, c)
  c = viewPolicies(s, c)
  const { width: w, height: h, gap } = v
  check([w, h, gap].every((n) => Number.isFinite(n) && n >= 0 && n <= 1e7))
  const scene = surface(s, window),
    root = scene.root
  const compact = !!v.compact || (!!root && (min(root, 'x', c, gap) > w || min(root, 'y', c, gap) > h))
  const p: Projection = { compact, groups: [], dividers: [] },
    rect = { x: 0, y: 0, w, h }
  if (compact) {
    const list = tabs(scene)
    const active = list.includes(s.focus) ? s.focus : (groups(root)[0]?.active ?? list[0])
    if (active) p.groups.push({ tabs: list, rect, active, floating: false })
    return p
  }
  const locked = new Set<string>()
  if (root) arrange(root, p, c, rect, '', gap, locked)
  const bounds = synchronize(p.dividers, locked)
  if (root && bounds.size) {
    const copy = structuredClone(root)
    walk(copy, (n) => {
      if (n.kind === 'split' && n.link) n.ratio = bounds.get(n.link) ?? n.ratio
    })
    p.dividers = []
    p.groups = []
    arrange(copy, p, c, rect, '', gap, locked)
    synchronize(p.dividers, locked)
  }
  for (const { id, frame } of scene.floats) {
    const fw = clamp(w * frame.w, c[id]?.minWidth ?? 168, w)
    const fh = clamp(h * frame.h, c[id]?.minHeight ?? 120, h)
    const r = {
      x: Math.min(w * frame.x, w - Math.min(w, fw)),
      y: Math.min(h * frame.y, h - Math.min(h, fh)),
      w: Math.min(w, fw),
      h: Math.min(h, fh),
    }
    p.groups.push({ rect: r, tabs: [id], active: id, floating: true })
  }
  return p
}

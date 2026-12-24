import type { Group, Rect } from '@dexagonal/panels'
import type { PanelWorkspace } from './workspace.js'

export interface Material {
  type?: 'solid' | 'translucent' | 'glass' | 'acrylic' | 'custom'
  tint?: string
  opacity?: number
  blur?: number
  saturation?: number
  highlight?: number
}
export interface Shape {
  type?: 'square' | 'round' | 'continuous' | 'chamfer' | 'polygon'
  size?: number
  /** Clockwise from top left. */
  corners?: readonly [number, number, number, number]
  /** A closed path in unit coordinates. Do not repeat the first vertex. */
  points?: ReadonlyArray<readonly [number, number]>
}
export type StripAction = 'expand' | 'overlay' | 'none'
export interface CollapseStyle {
  tabs?: 'icons' | 'labels' | 'both'
  click?: StripAction
  hover?: StripAction
  /** Dwell time in milliseconds before hover takes effect. */
  hoverDelay?: number
}
/** Line between a visible title bar and its panel content. */
export interface HeaderSeparator {
  visible?: boolean
  color?: string
  /** CSS pixels, from 0 to 16. Defaults to 1. */
  thickness?: number
}
export interface PanelStyle {
  collapse?: CollapseStyle
  material?: Material
  shape?: Shape
  border?: {
    color?: string
    width?: number
    glow?: number
    glowColor?: string
    innerGlow?: number
    shadow?: string
  }
  header?: {
    separator?: HeaderSeparator
    position?: 'top' | 'bottom' | 'hidden'
    height?: number
    padding?: number
    background?: string
    font?: string
    size?: number
    weight?: number
    color?: string
  }
  tabs?: {
    style?: 'plain' | 'pill' | 'underline' | 'boxed'
    gap?: number
    padding?: number
    active?: string
    inactive?: string
    selection?: string
  }
  dragHandle?: {
    position?: 'left' | 'right'
    visible?: boolean
    source?: 'all' | 'handle' | 'title' | 'tabs'
  }
  effects?: { focusGlow?: number; hoverGlow?: number; dragGlow?: number; duration?: number }
  tokens?: Record<`--dx-${string}`, string>
}
export type PartName =
  'header' | 'tab' | 'dragHandle' | 'actions' | 'menu' | 'divider' | 'dropIndicator' | 'surface'
export interface PartContext {
  element: HTMLElement
  host: PanelWorkspace
  windowId: string
  /** The active ID for a group, or the tab's own ID. */
  id: string
  selected: boolean
  compact: boolean
  floating: boolean
  collapsed?: Group['collapsed']
  label: string
}
export type PartMount = (context: PartContext) => void | (() => void)
export type PanelComponents = Partial<Record<PartName, PartMount>>
export interface Preferences {
  reducedMotion?: boolean
  reducedTransparency?: boolean
  lowPower?: boolean
}
export interface BackgroundContext {
  windowId: string
  element: HTMLElement
  motion: boolean
  transparency: boolean
}
export type Background = string | ((context: BackgroundContext) => void | (() => void))
// Optional materials subscribe per surface, including during uncommitted splitter gestures.
export const backgroundMasks = new WeakMap<
  HTMLElement,
  (frames: Iterable<{ group: HTMLElement; bounds?: Rect; style: PanelStyle }>) => void
>()
export interface Appearance extends Preferences {
  /** Applied in order. A panel cannot change its permissions through presentation. */
  defaults?: PanelStyle
  workspace?: PanelStyle
  group?: (group: Readonly<Group>) => PanelStyle | undefined
  panels?: Readonly<Record<string, PanelStyle>>
  components?: PanelComponents
  background?: Background
  divider?: { color?: string; thickness?: number }
  dropIndicator?: { fill?: string; color?: string; radius?: number }
}

export function resolveAppearance(
  a: Appearance | undefined,
  g: Group,
  id = g.active,
  local?: PanelStyle,
): PanelStyle {
  return mergePanelStyles(a?.defaults, a?.workspace, a?.group?.(g), a?.panels?.[id], local)
}

export const styleFields = [
  'material',
  'collapse',
  'shape',
  'border',
  'header',
  'tabs',
  'dragHandle',
  'effects',
  'tokens',
] as const

/** Merge partial styles by property without needing a live panel or a measured group. */
export function mergePanelStyles(...layers: (PanelStyle | undefined)[]): PanelStyle {
  const result: PanelStyle = {}
  for (const layer of layers) {
    if (!layer) continue
    const line = layer.header?.separator
    const inherited = result.header?.separator
    for (const key of styleFields) {
      const patch = layer[key]
      if (patch) Object.assign((result[key] ??= {}), patch)
    }
    if (line) result.header!.separator = { ...inherited, ...line }
  }
  return result
}

export function limit(x: number | undefined, fallback: number, min: number, max: number) {
  return Math.max(min, Math.min(max, x !== undefined && Number.isFinite(x) ? x : fallback))
}
export function corners(s: Shape, w: number, h: number) {
  const r = limit(s.size, 12, 0, Math.min(w, h) / 2)
  return (s.corners ?? [r, r, r, r]).map((c) => limit(c, r, 0, Math.min(w, h) / 2)) as [
    number,
    number,
    number,
    number,
  ]
}
export function polygon(s: Shape, w: number, h: number): [number, number][] | undefined {
  if (s.type === 'chamfer') {
    const [a, b, c, d] = corners(s, w, h)
    return [
      [0, a],
      [a, 0],
      [w - b, 0],
      [w, b],
      [w, h - c],
      [w - c, h],
      [d, h],
      [0, h - d],
    ]
  }
  if (
    s.type === 'polygon' &&
    s.points &&
    s.points.length >= 3 &&
    s.points.length <= 256 &&
    s.points.every((p) => p.length === 2 && p.every((n) => n >= 0 && n <= 1))
  ) {
    return s.points.map(([x, y]) => [x * w, y * h])
  }
  return undefined
}
/** Hit testing uses exactly the same local coordinates as the painted outline. */
export function containsPoint(s: Shape | undefined, x: number, y: number, w: number, h: number) {
  if (w <= 0 || h <= 0 || x < 0 || y < 0 || x > w || y > h) return false
  if (!s || s.type === 'square') return true
  const points = polygon(s, w, h)
  if (points) {
    let inside = false
    let [u, v] = points[points.length - 1]!
    for (const [a, b] of points) {
      if (b > y !== v > y && x < ((u - a) * (y - b)) / (v - b) + a) inside = !inside
      u = a
      v = b
    }
    return inside
  }
  if (s.type === 'polygon') return true
  const r = corners(s, w, h)[y < h / 2 ? (x < w / 2 ? 0 : 1) : x < w / 2 ? 3 : 2]
  const dx = Math.max(0, r - Math.min(x, w - x)),
    dy = Math.max(0, r - Math.min(y, h - y))
  const n = s.type === 'continuous' ? 4 : 2
  return dx ** n + dy ** n <= r ** n
}

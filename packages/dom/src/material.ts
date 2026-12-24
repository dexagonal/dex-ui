import type { Rect } from '@dexagonal/panels'
import { corners, limit, polygon, type PanelStyle, type Shape } from './appearance.js'
import { rect } from './elements.js'

const px = (v: number) => v + 'px'

export function styleTab(button: HTMLElement, style: PanelStyle) {
  const { tabs, header } = style
  if (tabs?.style) button.dataset.style = tabs.style
  if (tabs?.padding !== undefined) button.style.paddingInline = px(limit(tabs.padding, 10, 0, 60))
  const active = button.getAttribute('aria-selected') === 'true'
  const color = active ? (tabs?.active ?? header?.color) : tabs?.inactive
  if (color) button.style.color = color
  if (tabs?.selection) button.style.setProperty('--dx-selection', tabs.selection)
  if (header?.font) button.style.fontFamily = header.font
  if (header?.size !== undefined) button.style.fontSize = px(limit(header.size, 13, 8, 56))
  if (header?.weight !== undefined) button.style.fontWeight = String(limit(header.weight, 550, 1, 1000))
}

export function paint(group: HTMLElement, header: HTMLElement, list: HTMLElement, style: PanelStyle) {
  const { material: m, header: h, tabs, border, shape, effects } = style
  const set = (key: string, value: string) => group.style.setProperty('--dx-' + key, value)
  for (const [name, value] of Object.entries(style.tokens ?? {}))
    if (name.startsWith('--dx-')) group.style.setProperty(name, value)
  if (h?.position) group.dataset.header = h.position
  if (h?.height !== undefined) set('header', px(limit(h.height, 42, 28, 144)))
  if (h?.padding !== undefined) header.style.paddingInline = px(limit(h.padding, 6, 0, 80))
  if (h?.background) header.style.background = h.background
  const line = h?.separator
  if (line) {
    set('separator', px(line.visible === false ? 0 : limit(line.thickness, 1, 0, 16)))
    if (line.color) set('separator-color', line.color)
  }
  if (tabs?.gap !== undefined) list.style.gap = px(limit(tabs.gap, 0, 0, 50))
  if (shape) group.dataset.shape = shape.type ?? 'round'
  if (border?.color) group.style.borderColor = border.color
  if (border?.width !== undefined) group.style.borderWidth = px(limit(border.width, 1, 0, 16))
  if (border || effects) {
    group.dataset.lighting = ''
    if (border?.shadow) set('depth', border.shadow)
    if (border?.glowColor) set('light', border.glowColor)
    const size = limit(border?.glow, 0, 0, 96)
    set('glow', px(size))
    set('inner', px(limit(border?.innerGlow, 0, 0, 96)))
    set('focus', px(limit(effects?.focusGlow, size, 0, 96)))
    set('hover-glow', px(limit(effects?.hoverGlow, size, 0, 96)))
    set('drag-glow', px(limit(effects?.dragGlow, size, 0, 96)))
    set('duration', limit(effects?.duration, 140, 0, 1200) + 'ms')
  }
  if (m) paintMaterial(group, m)
}

export function paintMaterial(group: HTMLElement, m: NonNullable<PanelStyle['material']>) {
  const set = (key: string, value: string) => group.style.setProperty('--dx-' + key, value)
  const type = m.type ?? 'solid'
  const glass = type === 'glass' || type === 'acrylic'
  if (group.dataset.material !== type) group.dataset.material = type
  set('tint', m.tint ?? 'var(--dx-surface)')
  const opacity =
    type === 'solid'
      ? 1
      : limit(
          m.opacity,
          type === 'acrylic' ? 0.78 : glass ? 0.6 : type === 'translucent' ? 0.72 : 1,
          0,
          1,
        )
  set('alpha', opacity * 100 + '%')
  set('sheen', 100 * limit(m.highlight, glass ? 0.16 : 0, 0, 1) + '%')
  if (glass) {
    set(
      'filter',
      'blur(' +
        px(limit(m.blur, type === 'glass' ? 14 : 28, 0, 64)) +
        ') saturate(' +
        limit(m.saturation, 1.3, 0, 4) +
        ')',
    )
  } else group.style.removeProperty('--dx-filter')
}

// All continuous corners are scaled reflections of the same quarter curve.
let quarter: [number, number][] | undefined
export function outline(shape: Shape, w: number, h: number) {
  const points = polygon(shape, w, h)
  if (points || shape.type !== 'continuous') return points
  quarter ??= Array.from({ length: 11 }, (_, i) => {
    const angle = (Math.PI * i) / 20
    return [1 - Math.sqrt(Math.cos(angle)), 1 - Math.sqrt(Math.sin(angle))]
  })
  const [a, b, c, d] = corners(shape, w, h)
  const path: [number, number][] = []
  for (const [x, y] of quarter) path.push([x * a, y * a])
  for (const [x, y] of quarter) path.push([w - y * b, x * b])
  for (const [x, y] of quarter) path.push([w - x * c, h - y * c])
  for (const [x, y] of quarter) path.push([y * d, h - x * d])
  return path
}
const rounded = (x: number) => Math.round(x * 100) / 100
function clip(points: [number, number][], x: number, y: number) {
  return (
    'polygon(evenodd,' +
    points.map(([u, v]) => px(rounded(u - x)) + ' ' + px(rounded(v - y))).join(',') +
    ')'
  )
}
interface Contour {
  frame: string
  body: string
  edge: string
}
export type Contours = Map<string, Contour>

// Identically sized panels in a row can share the paths for this positioning pass.
function contour(shape: Shape, w: number, h: number, border: number, bar: number, paths: Contours) {
  const key =
    shape.type === 'continuous' || shape.type === 'chamfer'
      ? [shape.type, shape.size, shape.corners, w, h, border, bar].join(':')
      : ''
  const hit = key && paths.get(key)
  if (hit) return hit
  const points = outline(shape, w, h)
  if (!points) return
  const inner = border
    ? outline(shape, Math.max(0, w - 2 * border), Math.max(0, h - 2 * border))
    : points
  const result = {
    frame: clip(points, 0, 0),
    body: clip(inner ?? points, 0, bar),
    edge: points.map(([x, y]) => rounded(x) + ',' + rounded(y)).join(' '),
  }
  if (key) paths.set(key, result)
  return result
}
export function placeBody(
  group: HTMLElement,
  body: HTMLElement,
  r: Rect,
  style: PanelStyle,
  bar: number,
  paths: Contours,
) {
  const border = limit(style.border?.width, 1, 0, 16)
  const { x, y, w, h } = r
  const below = group.dataset.header === 'bottom'
  const offset = border + (below ? 0 : bar)
  rect(body, {
    x: x + border,
    y: y + offset,
    w: Math.max(0, w - 2 * border),
    h: Math.max(0, h - bar - 2 * border),
  })
  const shape = style.shape
  if (!shape) {
    body.style.removeProperty('--dx-body-radius')
    body.style.removeProperty('--dx-body-clip')
    if (below) body.style.setProperty('--dx-body-radius', 'var(--dx-radius) var(--dx-radius) 0 0')
    if (!bar) body.style.setProperty('--dx-body-radius', 'var(--dx-radius)')
    return
  }
  const poly = contour(shape, w, h, border, offset - border, paths)
  let halo
  if (poly) {
    group.style.clipPath = poly.frame
    body.style.setProperty('--dx-body-clip', poly.body)
    halo = trace(group, poly.edge, r, border, style)
  } else body.style.removeProperty('--dx-body-clip')
  const radius =
    poly || shape.type === 'square' || shape.type === 'polygon' ? [0, 0, 0, 0] : corners(shape, w, h)
  group.style.borderRadius = radius.map(px).join(' ')
  body.style.setProperty(
    '--dx-body-radius',
    radius.map((c, i) => px(bar && i < 2 !== below ? 0 : Math.max(c - border, 0))).join(' '),
  )
  return halo
}

// The glow must sit outside the clipping path. Keep its outline and the panel edge in sync.
function trace(group: HTMLElement, path: string, r: Rect, width: number, style: PanelStyle) {
  const namespace = 'http://www.w3.org/2000/svg'
  const make = (name: string) => {
    const svg = group.ownerDocument.createElementNS(namespace, 'svg')
    svg.classList.add(name)
    svg.setAttribute('aria-hidden', 'true')
    svg.append(group.ownerDocument.createElementNS(namespace, 'polygon'))
    return svg
  }
  const resize = (svg: SVGSVGElement) => {
    svg.setAttribute('width', String(r.w))
    svg.setAttribute('height', String(r.h))
    svg.firstElementChild!.setAttribute('points', path)
  }
  if (width > 0) {
    let edge = group.querySelector<SVGSVGElement>(':scope > .dx-outline')
    if (!edge) {
      edge = make('dx-outline')
      edge.style.inset = px(-width)
      edge.style.stroke = style.border?.color ?? 'var(--dx-line)'
      edge.style.strokeWidth = px(width * 2)
      group.append(edge)
    }
    resize(edge)
  }
  const e = style.effects
  if (!style.border?.glow && !e?.focusGlow && !e?.hoverGlow && !e?.dragGlow) return
  let halo = group.previousElementSibling as SVGSVGElement | null
  if (!halo?.classList.contains('dx-halo')) {
    halo = make('dx-halo')
    for (const key of ['light', 'glow', 'hover-glow', 'focus', 'drag-glow', 'duration']) {
      const name = '--dx-' + key
      halo.style.setProperty(name, group.style.getPropertyValue(name))
    }
    group.before(halo)
  }
  halo.style.left = px(r.x)
  halo.style.top = px(r.y)
  halo.style.zIndex = group.style.zIndex
  resize(halo)
  return halo
}

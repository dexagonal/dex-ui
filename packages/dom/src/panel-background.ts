import type { Rect } from '@dexagonal/panels'
import { backgroundMasks, corners, type Background, type Shape } from './appearance.js'
import { outline } from './material.js'

// Use the very same vertices as placeBody. Rounded corners use circular arcs,
// so the backdrop follows the CSS radius even at large sizes and high zoom.
function perimeter({ x, y, w, h }: Rect, shape: Shape) {
  const vertices = outline(shape, w, h)
  if (vertices) return 'M' + vertices.map(([u, v]) => `${x + u} ${y + v}`).join('L') + 'Z'
  const r = x + w,
    b = y + h
  if (shape.type === 'square' || shape.type === 'polygon') return `M${x} ${y}H${r}V${b}H${x}Z`
  const [tl, tr, br, bl] = corners(shape, w, h)
  const arc = (radius: number, u: number, v: number) => `A${radius} ${radius} 0 0 1 ${u} ${v}`
  return (
    `M${x + tl} ${y}H${r - tr}` +
    arc(tr, r, y + tr) +
    `V${b - br}` +
    arc(br, r - br, b) +
    `H${x + bl}` +
    arc(bl, x, b - bl) +
    `V${y + tl}` +
    arc(tl, x + tl, y) +
    'Z'
  )
}

/** Clip a single shared background to the docked panels, leaving gaps and cutouts clear. */
export function panelBackground(layer: Background): Background {
  return (context) => {
    const { element } = context
    const root = element.parentElement!
    const stop = typeof layer === 'function' ? layer(context) : undefined
    if (typeof layer === 'string') element.style.background = layer
    let themeRadius: number | undefined
    let previous: string | undefined
    backgroundMasks.set(root, (groups, styles) => {
      let path = ''
      for (const group of groups) {
        if (group.floating) continue
        const { shape, tokens } = styles.resolve(group)
        if (shape) path += perimeter(group.rect, shape)
        else {
          themeRadius ??= parseFloat(
            element.ownerDocument.defaultView!.getComputedStyle(root).getPropertyValue('--dx-radius'),
          )
          path += perimeter(group.rect, {
            type: 'round',
            size: tokens?.['--dx-radius'] ? parseFloat(tokens['--dx-radius']) : themeRadius,
          })
        }
      }
      if (path === previous) return
      previous = path
      element.style.clipPath = path ? `path(evenodd, "${path}")` : 'inset(50%)'
    })
    return () => {
      backgroundMasks.delete(root)
      stop?.()
    }
  }
}

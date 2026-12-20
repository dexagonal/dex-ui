import { clamp } from '@dexagonal/panels'
import type { Surface } from './surface.js'

export interface Placement {
  source: Surface
  left: number
  top: number
  width: number
  height: number
}

type Point = Pick<PointerEvent, 'clientX' | 'clientY' | 'screenX' | 'screenY'>
type Drop =
  | { kind: 'surface'; surface: Surface; x: number; y: number }
  | { kind: 'window'; placement: Placement }
  | { kind: 'chrome' }

function inside(x: number, y: number, width: number, height: number) {
  return x >= 0 && y >= 0 && x < width && y < height
}

// Browser frames include toolbars. Measure the viewport offset on a real pointer
// event when possible, and estimate it for windows the user hasn't touched yet.
const offsets = new WeakMap<Window, { x: number; y: number }>()
export function measureFrame(w: Window, p: Point) {
  const x = p.screenX - p.clientX - w.screenX
  const y = p.screenY - p.clientY - w.screenY
  if (inside(x, y, w.outerWidth - w.innerWidth + 2, w.outerHeight - w.innerHeight + 2))
    offsets.set(w, { x, y })
  else offsets.delete(w)
}
function inset(w: Window) {
  const x = clamp((w.outerWidth - w.innerWidth) / 2, 0, 12)
  return offsets.get(w) ?? { x, y: clamp(w.outerHeight - w.innerHeight - x, 0, 180) }
}

export function desktopDrag(source: Surface, handle: HTMLElement, down: PointerEvent) {
  const w = source.win
  const group = handle.closest('.dx-group')!.getBoundingClientRect()
  const width = Math.round(clamp(group.width + 20, 620, 1100))
  const height = Math.round(clamp(group.height + 20, 380, 850))
  const grabX = clamp(down.clientX - group.left, 0, width - 52)
  const grabY = clamp(down.clientY - group.top, 0, 56)
  const offset = inset(w)
  const measured = offsets.has(w)
  return (p: Point): Drop => {
    if (inside(p.clientX, p.clientY, w.innerWidth, w.innerHeight))
      return { kind: 'surface', surface: source, x: p.clientX, y: p.clientY }

    // Some browsers mask or invert screen coordinates. In that case the
    // captured client point still extends past the viewport in CSS pixels.
    const x = measured ? p.screenX : w.screenX + offset.x + p.clientX
    const y = measured ? p.screenY : w.screenY + offset.y + p.clientY
    if (inside(x - w.screenX, y - w.screenY, w.outerWidth, w.outerHeight)) return { kind: 'chrome' }
    let over: Surface | undefined
    for (const other of source.host.windows.values()) {
      if (other === source || other.win.closed || other.doc.hidden) continue
      const win = other.win
      if (
        inside(x - win.screenX, y - win.screenY, win.outerWidth, win.outerHeight) &&
        (!over || other.lastActive >= over.lastActive)
      )
        over = other
    }
    if (over) {
      const win = over.win
      const border = inset(win)
      const dx = x - win.screenX - border.x,
        dy = y - win.screenY - border.y
      return inside(dx, dy, win.innerWidth, win.innerHeight)
        ? { kind: 'surface', surface: over, x: dx, y: dy }
        : { kind: 'chrome' }
    }
    return {
      kind: 'window',
      placement: { source, left: Math.round(x - grabX), top: Math.round(y - grabY), width, height },
    }
  }
}

// The satellite stylesheet insets the first panel by 10px. Ask the browser
// for the estimated frame now, then use its actual dimensions on first paint.
export function popupPosition(p: Placement) {
  const toolbar = Math.min(67, inset(p.source.win).y)
  return ',left=' + (p.left - 10) + ',top=' + Math.round(p.top - 10 - toolbar)
}

export function alignPopup(s: Surface, p: Placement) {
  const w = s.win
  let retry = true
  const align = () => {
    if (w.closed || s.host.windows.get(s.id) !== s || !s.root.isConnected) return
    // Chromium can expose the requested viewport before it has created the OS frame.
    if (!w.outerWidth || !w.outerHeight || w.outerHeight < w.innerHeight) {
      if (retry) w.requestAnimationFrame(align)
      retry = false
      return
    }
    // A browser may choose a tab or constrain the size. Leave it in charge.
    if (Math.abs(w.innerWidth - p.width) > 4 || Math.abs(w.innerHeight - p.height) > 4) return
    const frame = inset(w)
    const panel = s.root.getBoundingClientRect()
    const left = Math.round(p.left - frame.x - panel.left)
    const top = Math.round(p.top - frame.y - panel.top)
    if (w.screenX === left && w.screenY === top) return
    try {
      w.moveTo(left, top)
    } catch {
      /* The browser controls window placement. */
    }
  }
  w.requestAnimationFrame(align)
}

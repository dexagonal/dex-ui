import { clamp, share, type Command, type Divider, type Rect } from '@dexagonal/panels'
import type { Surface } from './surface.js'

export interface Pointer extends Pick<PointerEvent, 'screenX' | 'screenY'> {
  x: number
  y: number
  clientX: number
  clientY: number
}
export function track(
  s: Surface,
  down: PointerEvent,
  update: (p: Pointer) => void,
  complete: () => void,
  abort: () => void,
  root = s.root,
) {
  if (down.button !== 0 || !down.isPrimary) return
  s.abortGesture?.()
  const { pointerId: id, clientX: x, clientY: y } = down
  let frame = 0
  let sample: Pointer | undefined
  const flush = () => {
    frame = 0
    if (sample) update(sample)
  }
  const move = (e: PointerEvent) => {
    if (e.pointerId !== id) return
    if (e.type === 'pointermove' && e.pointerType === 'mouse' && !(e.buttons & 1)) {
      cancel()
      return
    }
    sample = {
      x: e.clientX - x,
      y: e.clientY - y,
      clientX: e.clientX,
      clientY: e.clientY,
      screenX: e.screenX,
      screenY: e.screenY,
    }
    if (!frame) frame = s.win.requestAnimationFrame(flush)
  }
  const release = () => {
    root.removeEventListener('pointermove', move)
    root.removeEventListener('pointerup', up)
    root.removeEventListener('lostpointercapture', cancel)
    root.removeEventListener('pointercancel', cancel)
    s.win.removeEventListener('blur', cancel)
    if (root.hasPointerCapture(id)) root.releasePointerCapture(id)
    s.win.cancelAnimationFrame(frame)
    s.abortGesture = undefined
    delete s.root.dataset.resizing
  }
  const cancel = (event?: Event) => {
    if (event && 'pointerId' in event && (event.pointerId !== id || event.target !== root)) return
    release()
    abort()
  }
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return
    if (e.clientX !== x || e.clientY !== y || sample) move(e)
    release()
    if (sample) flush()
    complete()
  }
  root.setPointerCapture(id)
  root.addEventListener('pointermove', move)
  root.addEventListener('pointerup', up)
  root.addEventListener('lostpointercapture', cancel)
  root.addEventListener('pointercancel', cancel)
  s.win.addEventListener('blur', cancel)
  s.abortGesture = cancel
  down.preventDefault()
}

function change(s: Surface, e: PointerEvent, build: (p: Pointer) => Command, capture?: HTMLElement) {
  if (e.button !== 0 || !e.isPrimary) return
  const rev = s.host.store.revision
  let last: Command | undefined
  track(
    s,
    e,
    (point) => {
      if (s.host.store.revision !== rev) return
      last = build(point)
      s.position(s.layout(s.host.store.preview(last, rev)))
    },
    () => {
      if (last) s.host.run(last, rev)
      else s.position(s.projection)
    },
    () => s.position(s.projection),
    capture,
  )
  s.root.dataset.resizing = 'true'
}

/** WebKit can label the click after a touch as mouse input. Track the original pointer. */
export function doubleClick(b: HTMLElement, activate: (event: MouseEvent) => void) {
  let touch = false
  let tap: PointerEvent | undefined
  b.addEventListener('pointerdown', (event) => {
    touch = event.pointerType === 'touch' && event.isPrimary
  })
  b.addEventListener('click', (event) => {
    const previous = tap
    tap = touch && event.detail ? event : undefined
    touch = false
    if (
      tap &&
      previous &&
      tap.timeStamp - previous.timeStamp < 400 &&
      Math.hypot(tap.clientX - previous.clientX, tap.clientY - previous.clientY) < 20
    ) {
      tap = undefined
      activate(event)
    }
  })
  b.addEventListener('dblclick', (event) => {
    // A native double-click may follow the two touch events on the old element.
    if (b.isConnected) activate(event)
  })
}

export function splitter(s: Surface, b: HTMLElement, d: Divider) {
  const command = (ratio: number): Command => ({ type: 'resize', window: s.id, path: d.path, ratio })
  b.addEventListener('pointerdown', (e) => {
    b.focus({ preventScroll: true })
    // Keep both clicks targeted at the separator when capturing a drag.
    change(s, e, (p) => command(share(d, p[d.axis], s.projection.dividers)), b)
  })
  if (d.toggle) b.title += ' ' + s.labels.toggleGuide
  doubleClick(b, (e) => {
    if (e.shiftKey || !d.toggle) s.host.run(command(0.5))
    else s.host.invoke('toggleGroup', d.toggle)
  })
  b.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const step = e.shiftKey ? 2 : Math.max(12, d.span * 0.04)
    const keys: Record<string, number> = {
      ArrowLeft: -step,
      ArrowUp: -step,
      ArrowRight: step,
      ArrowDown: step,
    }
    const dx = keys[e.key]
    const ratio =
      e.key === 'Home'
        ? d.low / d.span
        : e.key === 'End'
          ? d.high / d.span
          : e.key === 'Enter'
            ? 0.5
            : dx !== undefined
              ? e.shiftKey
                ? clamp(d.offset + dx, d.low, d.high) / d.span
                : share(d, dx, s.projection.dividers)
              : undefined
    if (ratio === undefined) return
    e.preventDefault()
    e.stopPropagation()
    s.host.run(command(ratio))
  })
}

export function floatControl(s: Surface, b: HTMLElement, id: string, original: Rect, size: boolean) {
  const { width: w, height: h } = s.viewport
  const policy = s.host.store.policy(id)!
  const frame = s.state.floats.find((f) => f.id === id)!.frame
  const snap = (n: number, extent: number) => {
    const choices = [0, extent / 2, extent]
    return choices.find((v) => Math.abs(v - n) < 8) ?? clamp(n, 0, extent)
  }
  const command = (dx: number, dy: number, drag: boolean): Command => {
    // Keep the unmodified half of the stored frame, even when the viewport clamps it.
    const rect = size
      ? {
          ...frame,
          w: clamp(
            (original.w + dx) / w,
            Math.min(1 - frame.x, (policy.minWidth ?? 168) / w),
            1 - frame.x,
          ),
          h: clamp(
            (original.h + dy) / h,
            Math.min(1 - frame.y, (policy.minHeight ?? 120) / h),
            1 - frame.y,
          ),
        }
      : {
          ...frame,
          x: Math.min(1 - frame.w, snap(original.x + dx, w - original.w) / w),
          y: Math.min(1 - frame.h, snap(original.y + dy, h - original.h) / h),
        }
    return { type: 'frame', id, frame: rect, drag }
  }
  b.addEventListener('pointerdown', (e) => {
    const build = (p: Pointer) => command(p.x, p.y, true)
    if (!size && e.pointerType === 'mouse' && s.win === s.win.top && s.host.canTearOff(id))
      s.host.moves.pointer(b, s, id, e, build)
    else change(s, e, build)
  })
  b.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
    const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
    e.preventDefault()
    e.stopPropagation()
    s.host.run(command(dx * 16, dy * 16, false))
  })
}

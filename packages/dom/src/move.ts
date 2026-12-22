import {
  PanelError,
  hit,
  owner,
  tabs,
  type Command,
  type Rect,
  type Zone,
  type Layout,
} from '@dexagonal/panels'
import { rect, uuid } from './elements.js'
import { containsPoint } from './appearance.js'
import { track, type Pointer } from './gesture.js'
import { desktopDrag, type Placement } from './desktop.js'
import type { Surface } from './surface.js'
import type { PanelWorkspace } from './workspace.js'

interface Destination {
  s: Surface
  target?: string
}
interface Candidate extends Destination {
  zone: Zone
  line?: Rect
  mobile?: boolean
}
interface Drag {
  source: Surface
  id: string
  revision: number
  token: string
  keyboard: boolean
}
const mime = 'application/x-dex-panel'
const arrow: Record<string, Zone> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'top',
  ArrowDown: 'bottom',
  ' ': 'stack',
}

export function destinations(host: PanelWorkspace, id: string) {
  const result: Destination[] = []
  const source = owner(host.store.layout, id)
  for (const s of host.windows.values()) {
    if (source.id !== s.id && host.store.catalog[id]?.transfer === false) continue
    for (const g of s.projection.groups) {
      if (g.floating) continue
      const target =
        g.active !== id && !s.state.floats.some((f) => f.id === g.active)
          ? g.active
          : g.tabs.find((t) => t !== id && !s.state.floats.some((f) => f.id === t))
      if (target) result.push({ s, target })
    }
    if (s.id !== source.id || tabs(s.state).length > 1 || s.state.floats.some((f) => f.id === id))
      result.push({ s })
  }
  return result
}
function locate(s: Surface, id: string, clientX: number, clientY: number): Candidate | null {
  const box = s.root.getBoundingClientRect()
  const x = clientX - box.left,
    y = clientY - box.top
  const { width: w, height: h } = s.viewport
  if (x < 0 || y < 0 || x > w || y > h) return null
  const under = s.doc.elementFromPoint(clientX, clientY)
  const tab = under?.closest<HTMLElement>('[data-tab]')
  const target = tab?.dataset.tab
  if (tab && target && target !== id && s.chrome.contains(tab)) {
    const r = tab.getBoundingClientRect(),
      after = clientX - r.left > r.width * 0.5
    const line = {
      x: r.left - box.left + (after ? r.width : 0) - 2,
      y: r.top - box.top + 2,
      w: 4,
      h: r.height - 4,
    }
    return {
      s,
      target,
      zone: after ? 'after' : 'before',
      line,
      mobile: s.projection.compact && s.ordered().includes(id),
    }
  }
  // On a phone, dragging within the current surface only changes the local switcher.
  // Never split the hidden dock tree as a side effect of dropping on the active body.
  if (s.projection.compact && s.ordered().includes(id)) return null
  const strip = under?.closest<HTMLElement>('.dx-header')?.closest<HTMLElement>('.dx-group')
  const active = strip?.dataset.group
  if (
    strip &&
    s.chrome.contains(strip) &&
    strip.dataset.floating === 'false' &&
    active &&
    active !== id
  ) {
    return { s, target: active, zone: 'stack' }
  }
  const edge = x < 14 ? 'left' : w - x < 14 ? 'right' : y < 14 ? 'top' : h - y < 14 ? 'bottom' : null
  if (edge && !s.projection.compact) return { s, zone: edge }
  for (const g of s.projection.groups) {
    const zone = hit(g.rect, x, y)
    if (
      g.floating ||
      !zone ||
      !containsPoint(s.skin.resolve(g).shape, x - g.rect.x, y - g.rect.y, g.rect.w, g.rect.h)
    )
      continue
    const target = g.active === id ? g.tabs.find((t) => t !== id) : g.active
    if (!target) return null
    return { s, target, zone }
  }
  return !s.state.root ? { s, zone: 'stack' } : null
}

export class MoveSession {
  private drag?: Drag
  private candidate?: Candidate
  private placement?: Placement
  private index = 0
  private paint?: { win: Window; id: number }
  private hover?: Surface
  private choices: Destination[] = []
  constructor(private host: PanelWorkspace) {}
  get moving() {
    return !!this.drag
  }
  private begin(source: Surface, id: string, keyboard: boolean) {
    this.cancel()
    const token = uuid()
    this.drag = { id, source, revision: this.host.store.revision, keyboard, token }
    source.tab(id)?.classList.add('dx-source')
    for (const s of this.host.windows.values()) s.root.dataset.moving = id
    return token
  }
  enable(b: HTMLElement, s: Surface, id: string, bottom = false) {
    const capture = () => !bottom && s.win === s.win.top && this.host.canTearOff(id)
    b.draggable = true
    b.addEventListener('dragstart', (e) => {
      if (capture()) {
        e.preventDefault()
        return
      }
      if (!e.dataTransfer) return
      const token = this.begin(s, id, false)
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData(mime, token)
      e.dataTransfer.setDragImage(s.dragImage, 0, 0)
      this.hover = s
      this.ghost(s, e.clientX, e.clientY)
    })
    b.addEventListener('dragend', () => this.cancel())
    b.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && !capture()) return
      if (bottom && s.ordered().length > 5) return
      this.pointer(b, s, id, e)
    })
  }
  pointer(
    b: HTMLElement,
    s: Surface,
    id: string,
    e: PointerEvent,
    reposition?: (p: Pointer) => Command,
  ) {
    if (!e.isPrimary || e.button !== 0) return
    const route = e.pointerType === 'mouse' ? desktopDrag(s, b, e) : undefined
    let moving = false
    let frame: Command | undefined
    const resetFrame = () => {
      if (frame) s.position(s.projection)
      frame = undefined
    }
    track(
      s,
      e,
      (p) => {
        if (!moving && Math.hypot(p.x, p.y) < 6) return
        if (!moving) {
          this.begin(s, id, false)
          moving = true
        }
        if (!this.drag) return
        const drop = route?.(p)
        if (reposition && drop?.kind === 'surface' && drop.surface === s) {
          this.clearPreview()
          frame = reposition(p)
          s.position(s.layout(this.host.store.preview(frame, this.drag.revision)))
          return
        }
        resetFrame()
        if (!drop) this.previewAt(s, p.clientX, p.clientY)
        else if (drop.kind === 'surface') this.previewAt(drop.surface, drop.x, drop.y)
        else if (drop.kind === 'window') this.previewWindow(drop.placement, p)
        else this.clearPreview()
      },
      () => {
        if (!moving) b.click()
        else if (frame && this.drag) {
          const { revision } = this.drag
          this.cancel()
          if (!this.host.run(frame, revision)) resetFrame()
        } else this.commit()
      },
      () => {
        resetFrame()
        this.cancel()
      },
    )
  }
  listen(s: Surface) {
    const { root } = s
    const accepts = (e: DragEvent) =>
      !!this.drag && !this.drag.keyboard && e.dataTransfer?.types.includes(mime)
    let lastX = 0,
      lastY = 0
    const over = (e: DragEvent) => {
      if (!accepts(e)) return
      e.preventDefault()
      e.dataTransfer!.dropEffect = 'move'
      lastX = e.clientX
      lastY = e.clientY
      if (this.paint?.win === s.win) return
      this.flush()
      this.paint = {
        win: s.win,
        id: s.win.requestAnimationFrame(() => {
          this.paint = undefined
          this.previewAt(s, lastX, lastY)
        }),
      }
    }
    const drop = (e: DragEvent) => {
      if (!accepts(e)) return
      e.preventDefault()
      if (!this.drag || e.dataTransfer!.getData(mime) !== this.drag.token) {
        this.cancel()
        return
      }
      this.flush()
      this.previewAt(s, e.clientX, e.clientY)
      this.commit()
    }
    const leave = (e: DragEvent) => {
      if (!accepts(e) || (e.relatedTarget && root.contains(e.relatedTarget as Node))) return
      this.flush()
      s.overlay.hidden = true
      s.ghost.hidden = true
    }
    root.addEventListener('dragover', over)
    root.addEventListener('dragenter', over)
    root.addEventListener('dragleave', leave)
    root.addEventListener('drop', drop)
    return () => {
      root.removeEventListener('dragover', over)
      root.removeEventListener('dragenter', over)
      root.removeEventListener('dragleave', leave)
      root.removeEventListener('drop', drop)
    }
  }
  private flush() {
    if (this.paint) this.paint.win.cancelAnimationFrame(this.paint.id)
    this.paint = undefined
  }
  cancel() {
    this.flush()
    if (!this.drag) return
    this.drag = undefined
    this.placement = undefined
    this.candidate = undefined
    this.hover = undefined
    for (const s of this.host.windows.values()) s.hideMove()
  }
  private ghost(s: Surface, x: number, y: number) {
    const b = s.root.getBoundingClientRect(),
      ghost = s.ghost
    const title = this.host.view(this.drag!.id).title
    if (ghost.textContent !== title) ghost.textContent = title
    ghost.style.left = Math.max(0, Math.min(x - b.x + 14, b.width - 150)) + 'px'
    ghost.style.top = Math.max(0, Math.min(y - b.y + 16, b.height - (this.placement ? 104 : 42))) + 'px'
    ghost.hidden = false
  }
  private previewWindow(placement: Placement, p: Pointer) {
    const s = placement.source
    if (!this.placement) {
      this.clearPreview()
      this.hover = s
      s.guide.textContent = s.labels.tearOff
      s.guide.hidden = false
    }
    this.placement = placement
    this.ghost(s, p.clientX, p.clientY)
  }
  private clearPreview() {
    this.placement = undefined
    this.candidate = undefined
    if (!this.hover) return
    this.hover.skin.clearIndicator()
    this.hover.overlay.hidden = true
    this.hover.ghost.hidden = true
    this.hover.guide.hidden = true
    this.hover = undefined
  }
  private previewAt(s: Surface, x: number, y: number) {
    if (!this.drag) return
    if (this.placement) this.clearPreview()
    this.ghost(s, x, y)
    this.preview(s, locate(s, this.drag.id, x, y))
  }
  private command({ s, zone, target }: Candidate): Command {
    const { id, keyboard } = this.drag!
    return { type: 'place', id, window: s.id, target, zone, drag: !keyboard }
  }
  private preview(s: Surface, c: Candidate | null) {
    const { id, revision, keyboard, source } = this.drag!
    if (this.hover && this.hover !== s) {
      this.hover.skin.clearIndicator()
      this.hover.overlay.hidden = true
      this.hover.ghost.hidden = true
    }
    this.hover = s
    this.candidate = undefined
    const overlay = s.overlay
    overlay.hidden = false
    overlay.dataset.line = 'false'
    overlay.dataset.invalid = 'false'
    try {
      if (!c) throw new PanelError('target')
      let layout: Layout
      if (c.mobile) {
        if (revision !== this.host.store.revision) throw new PanelError('stale')
        if (this.host.store.catalog[id]?.move === false) throw new PanelError('locked')
        if (this.host.store.catalog[id]?.drag === false) throw new PanelError('dragDisabled')
        layout = this.host.store.layout
      } else layout = this.host.store.preview(this.command(c), revision)
      const area = c.line ?? s.layout(layout).groups.find((g) => g.tabs.includes(id))?.rect
      if (!area) throw new PanelError('target')
      rect(overlay, area)
      overlay.dataset.line = String(!!c.line)
      if (s.host.appearance?.components?.dropIndicator)
        s.skin.part('dropIndicator', overlay, id, true, s.labels[c.zone])
      else overlay.textContent = s.labels[c.zone]
      this.candidate = c
      if (keyboard) {
        const target = c.target ? this.host.view(c.target).title : s.labels.whole
        source.guide.hidden = false
        source.guide.textContent = [s.name, target, s.labels[c.zone], s.labels.moveGuide].join(' · ')
      }
    } catch (error) {
      if (!(error instanceof PanelError)) throw error
      overlay.dataset.invalid = 'true'
      if (s.host.appearance?.components?.dropIndicator)
        s.skin.part('dropIndicator', overlay, id, false, s.labels[error.code])
      else overlay.textContent = s.labels[error.code]
      rect(overlay, { x: 6, y: 6, w: s.root.clientWidth - 12, h: s.root.clientHeight - 12 })
    }
  }
  private commit() {
    if (!this.drag) return
    const { id, revision } = this.drag
    const c = this.candidate
    if (this.placement) {
      const placement = this.placement
      this.cancel()
      this.host.tearOff(id, revision, placement)
      return
    }
    if (!c) {
      this.cancel()
      return
    }
    const cmd = this.command(c)
    this.cancel()
    if (c.mobile && c.target) c.s.reorder(id, c.target, c.zone === 'after')
    else if (!this.host.run(cmd, revision)) return
    this.host.focus(id)
    c.s.announce(c.s.labels.saved)
  }
  keyboard(id: string) {
    const s = this.host.getSurface(id)
    if (this.host.store.catalog[id]?.move === false) {
      this.host.issue('locked', s)
      return
    }
    s.refreshSize()
    this.choices = destinations(this.host, id)
    const start = this.choices[0]
    if (!start) {
      this.host.issue('unavailable', s)
      return
    }
    this.begin(s, id, true)
    this.index = 0
    this.preview(start.s, { ...start, zone: 'stack' })
    // Move the keyboard away from the tab or button that normally owns the arrows.
    s.focusControl(s.guide)
  }
  key(e: KeyboardEvent) {
    if (!this.drag) return false
    if (e.key === 'Escape') {
      const { id, source } = this.drag
      this.cancel()
      source.abortGesture?.()
      this.host.focus(id)
      e.preventDefault()
      return true
    }
    if (!this.drag.keyboard) return false
    const zone = arrow[e.key]
    if (!zone && e.key !== 'Tab' && e.key !== 'Enter') return false
    e.preventDefault()
    if (e.key === 'Enter') {
      this.commit()
      return true
    }
    if (e.key === 'Tab')
      this.index = (this.index + this.choices.length + (e.shiftKey ? -1 : 1)) % this.choices.length
    const next = this.choices[this.index]!
    this.preview(next.s, { ...next, zone: zone ?? this.candidate?.zone ?? 'stack' })
    return true
  }
}

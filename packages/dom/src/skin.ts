import type { Group } from '@dexagonal/panels'
import { cleanup, el } from './elements.js'
import {
  limit,
  resolveAppearance,
  type Appearance,
  type PanelStyle,
  type PartName,
} from './appearance.js'
import type { Surface } from './surface.js'

/** One backdrop per window. Transient controls have a separate, shorter lifetime. */
export class Skin {
  #release?: () => void
  #background?: Appearance
  #divider?: { color: string; size: string }
  #parts: (() => void)[] = []
  #dismissMenu?: () => void
  #dismissIndicator?: () => void
  #currentIndicator?: string
  #styles = new Map<string, PanelStyle>()
  constructor(private readonly s: Surface) {}
  reset() {
    this.#styles.clear()
    for (const f of this.#parts.splice(0).reverse()) f()
  }
  resolve(g: Group, id = g.active) {
    let style = this.#styles.get(id)
    if (!style) {
      const host = this.s.host
      style = resolveAppearance(host.appearance, g, host.store.source(id), host.view(id).appearance)
      this.#styles.set(id, style)
    }
    return style
  }
  trackHover(group: HTMLElement, body: HTMLElement) {
    // Body roots live beside the frame so content keeps its identity during docking.
    const over = () => group.toggleAttribute('data-over', true)
    const out = () => group.removeAttribute('data-over')
    if (body.matches(':hover')) over()
    this.#parts.push(cleanup(body, 'pointerenter', over), cleanup(body, 'pointerleave', out))
  }
  part(key: PartName, element: HTMLElement, id: string, selected = true, label = '') {
    const s = this.s
    const render = s.host.appearance?.components?.[key]
    if (!render) return
    if (key === 'dropIndicator') {
      const identity = JSON.stringify([id, label, element.dataset.invalid])
      if (identity === this.#currentIndicator) return
      this.clearIndicator()
      this.#currentIndicator = identity
      element.textContent = label
    }
    element.dataset.part = key
    const group = s.projection.groups.find((g) => g.active === id || g.tabs.includes(id))
    const dispose = render({
      element,
      host: s.host,
      id,
      windowId: s.id,
      selected,
      compact: s.projection.compact,
      floating: !!group?.floating,
      collapsed: group?.collapsed,
      label,
    })
    if (typeof dispose !== 'function') return
    if (key === 'menu') this.#dismissMenu = dispose
    else if (key === 'dropIndicator') this.#dismissIndicator = dispose
    else this.#parts.push(dispose)
  }
  observeMenu(menu: HTMLElement, position: () => void) {
    // React portals and asynchronously loaded content can change the menu's height.
    const win = menu.ownerDocument.defaultView!
    let frame = 0
    const observer = new win.ResizeObserver(() => {
      if (!frame)
        frame = win.requestAnimationFrame(() => {
          frame = 0
          position()
        })
    })
    observer.observe(menu)
    const release = this.#dismissMenu
    this.#dismissMenu = () => {
      observer.disconnect()
      win.cancelAnimationFrame(frame)
      release?.()
    }
  }
  closeMenu() {
    this.#dismissMenu?.()
    this.#dismissMenu = undefined
  }
  clearIndicator() {
    this.#dismissIndicator?.()
    this.#dismissIndicator = undefined
    this.#currentIndicator = undefined
    delete this.s.overlay.dataset.part
  }
  configure(a?: Appearance) {
    const { root, overlay } = this.s
    if (this.#divider) {
      root.style.setProperty('--dx-divider-color', this.#divider.color)
      root.style.setProperty('--dx-divider-size', this.#divider.size)
      this.#divider = undefined
    }
    if (a?.divider)
      this.#divider = {
        color: root.style.getPropertyValue('--dx-divider-color'),
        size: root.style.getPropertyValue('--dx-divider-size'),
      }
    for (const key of ['--dx-overlay', '--dx-accent', '--dx-radius']) overlay.style.removeProperty(key)
    if (a?.divider?.color) root.style.setProperty('--dx-divider-color', a.divider.color)
    if (a?.divider?.thickness !== undefined)
      root.style.setProperty('--dx-divider-size', limit(a.divider.thickness, 3, 0, 24) + 'px')
    if (a?.dropIndicator?.fill) overlay.style.setProperty('--dx-overlay', a.dropIndicator.fill)
    if (a?.dropIndicator?.color) overlay.style.setProperty('--dx-accent', a.dropIndicator.color)
    if (a?.dropIndicator?.radius !== undefined)
      overlay.style.setProperty('--dx-radius', limit(a.dropIndicator.radius, 12, 0, 128) + 'px')

    const old = this.#background
    if (
      a &&
      old &&
      old.background === a.background &&
      old.lowPower === a.lowPower &&
      old.reducedMotion === a.reducedMotion &&
      old.reducedTransparency === a.reducedTransparency
    )
      return
    this.#release?.()
    this.#release = undefined
    this.#background = a && {
      background: a.background,
      lowPower: a.lowPower,
      reducedMotion: a.reducedMotion,
      reducedTransparency: a.reducedTransparency,
    }
    if (!a) return
    const { win, doc, id } = this.s
    const bg = el(doc, 'div', 'dx-backdrop')
    bg.setAttribute('aria-hidden', 'true')
    bg.inert = true
    if (a.background) root.prepend(bg)
    const media = win.matchMedia('(prefers-reduced-motion: reduce)')
    const contrast = win.matchMedia('(prefers-reduced-transparency: reduce)')
    let release: void | (() => void)
    const refresh = () => {
      release?.()
      release = undefined
      bg.replaceChildren()
      const transparency = !(a.reducedTransparency || contrast.matches)
      const motion = !(a.lowPower || a.reducedMotion || media.matches)
      root.dataset.motion = String(motion)
      root.dataset.transparency = String(transparency)
      if (typeof a.background === 'function')
        release = a.background({ element: bg, windowId: id, motion, transparency })
      else if (a.background) bg.style.background = a.background
    }
    this.#release = () => {
      media.removeEventListener('change', refresh)
      contrast.removeEventListener('change', refresh)
      release?.()
      bg.remove()
      delete root.dataset.motion
      delete root.dataset.transparency
    }
    media.addEventListener('change', refresh)
    contrast.addEventListener('change', refresh)
    refresh()
  }
  dispose() {
    this.closeMenu()
    this.clearIndicator()
    this.reset()
    this.configure()
  }
}

import {
  project,
  surface,
  groups,
  walk,
  type Layout,
  type Projection,
  type Viewport,
} from '@dexagonal/panels'
import type { PanelWorkspace } from './workspace.js'
import type { Mode, Theme } from './options.js'
import { button, cleanup, el } from './elements.js'
import { measureFrame } from './desktop.js'
import { addSwitcher } from './chrome.js'
import { TabStrips } from './tab-strip.js'

import { Skin } from './skin.js'
import { Frames } from './frames.js'
import { stripPreview } from './strip-preview.js'

export class Surface {
  readonly preview = stripPreview(this)
  readonly skin = new Skin(this)
  readonly strips = new TabStrips()
  readonly doc: Document
  readonly win: Window
  readonly chrome: HTMLElement
  readonly toast: HTMLElement
  readonly overlay: HTMLElement
  readonly dragImage: HTMLCanvasElement
  readonly ghost: HTMLElement
  readonly guide: HTMLElement
  projection: Projection = { compact: false, groups: [], dividers: [] }
  mode: Mode = 'auto'
  sheet?: string
  companion?: string
  menu?: HTMLElement
  lastActive = Date.now()
  abortGesture?: () => void
  #beforeFocus: Mode = 'auto'
  #order: string[]
  #previous?: string
  #frames = new Frames()
  #dispose: (() => void)[] = []
  #timeout?: number
  #focusBack?: HTMLElement
  #lastWidth = -1
  #lastHeight = -1

  constructor(
    readonly host: PanelWorkspace,
    readonly root: HTMLElement,
    readonly id: string,
    readonly name: string,
  ) {
    this.#order = [...new Set(host.options.order ?? [])]
    this.doc = root.ownerDocument
    this.win = this.doc.defaultView!
    root.classList.add('dx-surface')
    this.chrome = el(this.doc, 'div', 'dx-chrome')
    this.toast = el(this.doc, 'div', 'dx-toast')
    this.toast.setAttribute('role', 'status')
    this.overlay = el(this.doc, 'div', 'dx-target')
    this.guide = el(this.doc, 'div', 'dx-guide')
    this.guide.setAttribute('role', 'status')
    this.guide.tabIndex = -1
    this.guide.addEventListener('blur', () => host.moves.cancel())
    this.ghost = el(this.doc, 'div', 'dx-ghost')
    // A rendered, transparent pixel suppresses the OS drag duplicate while the
    // regular DOM label tracks the current window, including on WebKit.
    this.dragImage = el(this.doc, 'canvas', 'dx-drag-image')
    this.dragImage.width = this.dragImage.height = 1
    this.dragImage.setAttribute('aria-hidden', 'true')
    this.dragImage.getContext('2d')?.clearRect(0, 0, 1, 1)
    root.append(this.dragImage)
    this.hideMove()
    root.append(this.chrome, this.toast, this.overlay, this.ghost, this.guide)
    const focus = (event: Event) => {
      // Each workspace owns its direct panel containers, even when a panel embeds another workspace.
      let child = event.target as HTMLElement | null
      while (child && child.parentElement !== root) child = child.parentElement
      const panel = child?.dataset.panel
      if (panel && panel !== this.sheet && panel !== this.preview.id && host.bodies.get(panel) === child)
        host.select(panel)
    }
    let resizeFrame = 0
    const resize = () => {
      resizeFrame = 0
      this.refreshSize()
    }
    // Firefox delivers observations on the owning document's refresh cycle.
    // The opener can be throttled while its detached window is in use.
    const observer = new this.doc.defaultView!.ResizeObserver(() => {
      if (!resizeFrame) resizeFrame = this.win.requestAnimationFrame(resize)
    })
    observer.observe(root)
    // Both pointer actions and shortcuts can focus controls in a different
    // window. Capture the input before a tab or divider consumes the event.
    const pointerInput = (pointer: boolean) => {
      if (this.chrome.hasAttribute('data-pointer') === pointer) return
      for (const s of host.windows.values()) s.chrome.toggleAttribute('data-pointer', pointer)
    }
    this.#dispose.push(
      () => {
        observer.disconnect()
        this.win.cancelAnimationFrame(resizeFrame)
      },
      cleanup(this.win, 'focus', () => {
        this.lastActive = Date.now()
      }),
      cleanup(
        root,
        'pointerdown',
        (event) => {
          this.lastActive = Date.now()
          measureFrame(this.win, event as PointerEvent)
          focus(event)
        },
        true,
      ),
      cleanup(root, 'focusin', focus),
      cleanup(
        this.doc,
        'pointerdown',
        (e) => {
          pointerInput(true)
          if (!this.menu || this.menu.contains(e.target as Node)) return
          const trigger = (e.target as Element).closest?.('[data-action=menu]')
          if (!this.chrome.contains(trigger)) this.closeMenu()
        },
        true,
      ),
      cleanup(this.doc, 'keydown', () => pointerInput(false), true),
      cleanup(this.doc, 'keydown', (e) => {
        const active = this.doc.activeElement
        if (
          active !== this.doc.body &&
          active?.closest('.dx-surface, dialog[open]') !== root &&
          !(host.moves.moving && (e as KeyboardEvent).key === 'Escape')
        )
          return
        host.key(this, e as KeyboardEvent)
      }),
      host.moves.listen(this),
    )
  }
  // A new popup can receive input after its stylesheet loads but before its
  // scheduled resize. Flush that resize first so it won't dismiss the new UI.
  refreshSize() {
    if (this.#lastWidth === this.root.clientWidth && this.#lastHeight === this.root.clientHeight) return
    this.abortGesture?.()
    if (this.#lastWidth >= 0) this.host.moves.cancel()
    this.render()
  }
  get labels() {
    return this.host.labels
  }
  get state() {
    return surface(this.host.store.layout, this.id)
  }
  get viewport(): Viewport {
    const { clientWidth: width, clientHeight: height } = this.root
    const gap = this.host.options.gap ?? 10
    const compact =
      this.mode !== 'auto' || width < (this.host.options.compactWidth ?? 600) || height < 230
    return { width, height, gap, compact }
  }
  ordered() {
    // Focusing a float changes its z-order, never its place in keyboard traversal.
    const { root, floats } = this.state
    const local = [...groups(root).flatMap((g) => g.tabs), ...floats.map((f) => f.id).sort()]
    return [
      ...this.#order.filter((t) => local.includes(t)),
      ...local.filter((t) => !this.#order.includes(t)),
    ]
  }
  active() {
    const focus = this.host.store.layout.focus
    const ids = this.ordered()
    return ids.includes(focus)
      ? focus
      : this.#previous && ids.includes(this.#previous)
        ? this.#previous
        : (this.projection.groups[0]?.active ?? ids[0])
  }
  keyboardPanel() {
    const data = this.doc.activeElement?.closest<HTMLElement>(
      '.dx-surface, .dx-body, .dx-tab, .dx-nav-tab, .dx-group, .dx-corner',
    )?.dataset
    const id = this.menu?.dataset.owner ?? data?.panel ?? data?.tab ?? data?.group ?? data?.for
    return id && this.ordered().includes(id) ? id : this.active()
  }
  reorder(id: string, target: string, after = false) {
    if (this.host.store.policy(id)?.move === false || !this.ordered().includes(id)) return
    const list = this.ordered().filter((t) => t !== id)
    const i = list.indexOf(target)
    if (i < 0) return
    list.splice(i + Number(after), 0, id)
    this.#order = list
    this.host.options.onOrder?.(list, this.id)
    this.render()
  }
  setMode(mode: Mode) {
    if (mode === 'focus' && this.mode !== 'focus') this.#beforeFocus = this.mode
    this.mode = mode
    this.sheet = undefined
    this.render()
    this.host.options.onMode?.(mode, this.id)
  }
  toggleFocus(id = this.active()) {
    if (id) this.host.select(id)
    this.setMode(this.mode === 'focus' ? this.#beforeFocus : 'focus')
    if (id) this.host.focus(id)
  }
  showSheet(id?: string) {
    this.sheet = id
    this.render()
    if (id) this.host.bodies.get(id)?.focus({ preventScroll: true })
  }
  tab(id: string) {
    return this.doc.getElementById(this.host.prefix + id + '-tab') ?? this.host.bodies.get(id) ?? null
  }
  group(id: string) {
    return this.projection.groups.find((g) => g.tabs.includes(id))
  }
  groupAction(id: string) {
    const group = this.group(id)
    return group?.collapsed ? 'expand' : group?.collapsible ? 'collapse' : undefined
  }
  focusControl(target: HTMLElement | null) {
    if (!target) return
    const hidden = target.closest<HTMLElement>('.dx-group[data-header="hidden"]')
    if (hidden) target = this.host.bodies.get(hidden.dataset.group!) ?? target
    const previous = this.doc.activeElement
    target.focus({ preventScroll: true })
    // Firefox can use the first request to activate a different window.
    // Retry only when the intended control still hasn't received focus.
    if (previous !== target && this.doc.activeElement === previous) target.focus({ preventScroll: true })
    if (target.dataset.tab) this.strips.focus(target.dataset.tab)
  }
  announce(message: string) {
    this.win.clearTimeout(this.#timeout)
    this.toast.textContent = message
    this.#timeout = this.win.setTimeout(() => {
      this.toast.textContent = ''
    }, 2600)
  }
  popup(node: HTMLElement, id: string, trigger?: HTMLElement) {
    this.closeMenu()
    const current = this.doc.activeElement as HTMLElement | null
    this.#focusBack =
      trigger ??
      (current && this.root.contains(current) && this.keyboardPanel() === id
        ? current
        : (this.tab(id) ?? undefined))
    node.dataset.owner = id
    if (trigger?.hasAttribute('aria-haspopup')) trigger.setAttribute('aria-expanded', 'true')
    this.menu = node
    this.root.append(node)
  }
  closeMenu(restore = false) {
    if (!this.menu) return
    this.skin.closeMenu()
    this.menu.remove()
    this.menu = undefined
    if (this.#focusBack?.hasAttribute('aria-haspopup'))
      this.#focusBack.setAttribute('aria-expanded', 'false')
    if (restore) this.focusControl(this.#focusBack ?? null)
    this.#focusBack = undefined
  }
  hideMove() {
    this.skin.clearIndicator()
    this.overlay.hidden = true
    this.ghost.hidden = true
    this.guide.hidden = true
    this.root.removeAttribute('data-moving')
    this.root.querySelectorAll('.dx-source').forEach((t) => t.classList.remove('dx-source'))
  }
  focusResize(id: string) {
    this.refreshSize()
    const corner = this.chrome.querySelector<HTMLButtonElement>('.dx-corner[data-for="' + id + '"]')
    // Ancestors come before their children. Start with the innermost enabled split.
    let path: string | undefined
    walk(this.state.root, (node, location) => {
      if (node.kind === 'stack' && node.tabs.includes(id)) path = location
    })
    const target =
      corner ??
      [...this.chrome.querySelectorAll<HTMLElement>('.dx-divider[tabindex="0"]')]
        .reverse()
        .find((d) => path?.startsWith(d.dataset.path!))
    if (target) {
      target.focus()
      this.announce(corner ? this.labels.resizeFloatGuide : this.labels.resizeGuide)
    } else this.host.issue('resizeDisabled', this)
  }
  layout(layout: Layout): Projection {
    const viewport = this.viewport
    const { width: w, height: h, gap } = viewport
    const p = project(layout, this.id, viewport, this.host.store.catalog)
    const first = p.groups[0]
    if (!p.compact || !first) return p
    let focused = first.tabs.includes(layout.focus)
      ? layout.focus
      : this.#previous && first.tabs.includes(this.#previous)
        ? this.#previous
        : first.active
    // Focusing the right hand pane must not replace the left hand pane.
    const [primary, secondary] = this.projection.groups
    if (
      this.mode === 'compare' &&
      this.projection.compact &&
      primary &&
      secondary?.active === focused &&
      focused === this.companion &&
      first.tabs.includes(primary.active)
    )
      focused = primary.active
    first.active = focused
    if (this.mode === 'focus') return p
    const bodyHeight = Math.max(0, h - (h < 360 ? 48 : 64))
    first.rect.h = bodyHeight
    const other =
      this.companion && this.companion !== focused && first.tabs.includes(this.companion)
        ? this.companion
        : first.tabs.find((t) => t !== focused)
    const min = (id: string) => this.host.store.policy(id)?.minWidth ?? 168
    const minH = (id: string) => this.host.store.policy(id)?.minHeight ?? 120
    if (
      this.mode === 'compare' &&
      other &&
      w >= min(focused) + min(other) + gap &&
      bodyHeight >= Math.max(minH(focused), minH(other))
    ) {
      const column = Math.max(min(focused), Math.min(w - gap - min(other), Math.round((w - gap) / 2)))
      first.rect.w = column
      p.groups.push({
        rect: { x: column + gap, y: 0, w: w - gap - column, h: bodyHeight },
        tabs: [other],
        active: other,
        floating: false,
      })
    } else if (this.sheet && this.sheet !== focused && first.tabs.includes(this.sheet)) {
      const top = Math.max(0, Math.floor(bodyHeight * 0.24))
      p.groups.push({
        rect: { x: 0, y: top, w, h: bodyHeight - top },
        tabs: [this.sheet],
        active: this.sheet,
        floating: true,
      })
    }
    return p
  }
  // A change of focus between visible docked panels affects only the active styling.
  // Custom renderers can read focus from the host, so let them run as usual.
  #restyleFocus() {
    const design = this.host.appearance
    if (this.projection.compact || design?.components || design?.group) return false
    const id = this.host.store.layout.focus
    const group = this.group(id)
    if (group && (group.active !== id || group.floating)) return false
    if (group) {
      this.#previous = id
      this.strips.focus(id)
    }
    this.#frames.highlight(id)
    return true
  }
  repaint(simple: boolean) {
    this.preview.close()
    this.abortGesture?.()
    this.skin.configure(this.host.appearance)
    if (simple && this.#frames.updateMaterials(this)) this.closeMenu()
    else this.render()
  }
  render(focusOnly = false) {
    this.closeMenu()
    this.abortGesture?.()
    const { clientWidth, clientHeight } = this.root
    if (
      focusOnly &&
      !this.preview.id &&
      this.#lastWidth === clientWidth &&
      this.#lastHeight === clientHeight &&
      this.#restyleFocus()
    )
      return
    this.#lastWidth = clientWidth
    this.#lastHeight = clientHeight
    const old = this.doc.activeElement
    const oldId = old?.id
    const oldGroup = this.chrome.contains(old)
      ? old?.closest<HTMLElement>('.dx-group')?.dataset.group
      : undefined
    const list = this.ordered()
    const focus = this.host.store.layout.focus
    if (list.includes(focus) && this.sheet !== focus) this.#previous = focus
    if (!list.includes(this.sheet ?? '')) this.sheet = undefined
    const p = this.layout(this.host.store.layout)
    const visible = new Set(p.groups.filter((g) => !g.collapsed).map((g) => g.active))
    this.preview.close(false, visible)
    this.projection = p
    if (!p.compact || p.groups[1]?.active !== this.sheet) this.sheet = undefined
    this.root.dataset.compact = String(p.compact)
    this.root.dataset.mode = this.mode
    this.strips.reset(focusOnly)
    this.skin.reset()
    this.chrome.replaceChildren()
    if (!p.groups.length) {
      this.chrome.append(el(this.doc, 'p', 'dx-empty', this.labels.empty))
      if (this.host.store.layout.windows.length > 1) {
        const gather = button(this.doc, this.labels.gather, 'dx-collect', () =>
          this.host.invoke('gather'),
        )
        gather.textContent = this.labels.gather
        this.chrome.append(gather)
      }
    }
    for (const id of list) {
      const b = this.host.bodies.get(id)!
      if (b.hidden === visible.has(id) || b.dataset.window !== this.id) {
        b.hidden = !visible.has(id)
        b.dataset.window = this.id
        this.host.options.onVisibility?.(id, !b.hidden, this.id)
      }
      // A custom header can omit the tab referenced by aria-labelledby.
      b.setAttribute('aria-label', this.host.view(id).title)
    }
    this.#frames.build(this, p)
    if (p.compact && this.mode !== 'focus' && list.length) addSwitcher(this, list)
    this.position(p)
    if (old && !old.isConnected) {
      const replacement = oldId ? this.doc.getElementById(oldId) : null
      this.focusControl(
        replacement ?? (oldGroup === focus ? (this.host.bodies.get(focus) ?? null) : null),
      )
    }
  }
  position(p: Projection) {
    this.#frames.position(p)
    this.#frames.mask(this.root)
  }
  setTheme(theme: Theme) {
    this.root.dataset.dexTheme = theme
    this.#frames.mask(this.root)
  }
  destroy() {
    this.preview.close()
    this.abortGesture?.()
    this.closeMenu()
    for (const fn of this.#dispose.splice(0)) fn()
    this.win.clearTimeout(this.#timeout)
    for (const node of this.root.querySelectorAll(':scope > dialog.dx-dialog')) node.remove()
    this.strips.reset()
    this.skin.dispose()
    this.#frames.clear()
    this.chrome.remove()
    this.overlay.remove()
    this.toast.remove()
    this.ghost.remove()
    this.dragImage.remove()
    this.guide.remove()
    this.root.classList.remove('dx-surface')
    for (const k of ['mode', 'compact', 'dexTheme']) delete this.root.dataset[k]
  }
}

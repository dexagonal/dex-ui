import type { Appearance } from './appearance.js'
import { PanelError, PanelStore, owner, tabs, type Command, type Layout } from '@dexagonal/panels'
import { cleanup, el, uuid } from './elements.js'
import { english, type Issue, type Labels, type Mode, type PanelOptions, type Theme } from './options.js'
import { actions, binding, keymap, type Keymap, type Action } from './shortcuts.js'
import { Surface } from './surface.js'
import { alignPopup, popupPosition, type Placement } from './desktop.js'
import { MoveSession } from './move.js'
import { allowsViewAction, openKeys, openMenu, openDestination, refreshShortcuts } from './menu.js'

/** One coordinator per application workspace. Use run for operations that can open a host window. */
export class PanelWorkspace {
  readonly windows = new Map<string, Surface>()
  readonly bodies = new Map<string, HTMLElement>()
  readonly labels: Labels
  readonly moves = new MoveSession(this)
  readonly prefix = 'dx-' + uuid() + '-'
  private cleanups: (() => void)[] = []
  private releases = new Map<string, () => void>()
  private copies?: Layout['copies']
  private shortcuts: Keymap
  private theme: Theme
  private design?: Appearance
  private closing = false
  private serial = 0
  private interval?: number

  constructor(
    readonly root: HTMLElement,
    readonly store: PanelStore,
    readonly options: PanelOptions,
  ) {
    this.design = options.appearance
    this.labels = { ...english, ...options.labels }
    this.shortcuts = keymap(options.keymap)
    this.theme = options.theme ?? 'auto'
    if ((options.gap ?? 10) < 1 || !Number.isFinite(options.gap ?? 10)) throw new RangeError('gap')
    for (const id of Object.keys(store.catalog))
      if (!Object.hasOwn(options.panels, id)) throw new PanelError('missing')
    for (const w of store.layout.windows.slice(1)) store.dispatch({ type: 'recover', window: w.id })
    try {
      this.syncViews()
      this.attach(root, 'main', this.labels.main)
      this.cleanups.push(
        store.subscribe(({ reason, copiedFrom }) => {
          if (['split', 'clone', 'closeCopy', 'restore', 'undo', 'redo'].includes(reason))
            this.syncViews(copiedFrom)
          this.sync(reason === 'focus')
        }),
        cleanup(this.main.win, 'pagehide', (event) => {
          this.moves.cancel()
          // A cached page keeps its JS heap. Reattach the actual containers before losing their hosts.
          if ((event as PageTransitionEvent).persisted) {
            for (const w of this.store.layout.windows.slice(1))
              this.store.dispatch({ type: 'recover', window: w.id })
          }
          this.closeChildren()
        }),
      )
      this.sync()
    } catch (error) {
      this.destroy()
      throw error
    }
  }
  get main() {
    return this.windows.get('main')!
  }
  get keys() {
    return { ...this.shortcuts }
  }
  get supportsWindows() {
    return this.options.allowWindows !== false
  }
  canTearOff(id: string) {
    const policy = this.store.policy(id)
    const allow = this.options.allowTearOff
    return (
      this.supportsWindows &&
      !!policy &&
      policy.move !== false &&
      policy.drag !== false &&
      policy.transfer !== false &&
      (typeof allow === 'function' ? allow(this.store.source(id)) : allow !== false)
    )
  }
  tearOff(id: string, revision: number, placement: Placement) {
    if (
      !this.canTearOff(id) ||
      this.store.revision !== revision ||
      this.getSurface(id) !== placement.source
    )
      return false
    const command: Command = { type: 'extract', id, window: 'window-' + uuid() }
    const changed = this.transaction(
      () => this.store.preview(command, revision),
      () => this.store.dispatch(command, revision),
      placement,
    )
    if (changed) this.focus(id)
    return changed
  }
  view(id: string) {
    const source = this.store.source(id)
    const view = this.options.panels[source]!
    return source === id ? view : { ...view, title: view.title + ' · ' + id.split('.').at(-1) }
  }
  private syncViews(copiedFrom?: string) {
    // Registered views belong to the host for its lifetime, even if an app
    // temporarily excludes one from its current layout. Only copies can close.
    const { copies } = this.store.layout
    const added = this.bodies.size ? [] : Object.keys(this.store.catalog)
    for (const id of Object.keys(copies ?? {})) {
      if (!this.bodies.has(id)) added.push(id)
    }
    const removed = Object.keys(this.copies ?? {}).filter((id) => !copies || !Object.hasOwn(copies, id))
    this.copies = copies
    if (!added.length && !removed.length) return
    for (const id of removed) {
      this.releases.get(id)?.()
      this.releases.delete(id)
      this.bodies.get(id)!.remove()
      this.bodies.delete(id)
    }
    for (const id of added) {
      const body = el(this.root.ownerDocument, 'section', 'dx-body')
      body.id = this.prefix + id + '-panel'
      body.dataset.panel = id
      body.setAttribute('role', 'tabpanel')
      body.setAttribute('aria-labelledby', this.prefix + id + '-tab')
      body.tabIndex = 0
      body.hidden = true
      this.bodies.set(id, body)
      const release = this.options.panels[this.store.source(id)]!.mount(body, id, copiedFrom)
      if (release) this.releases.set(id, release)
    }
    this.options.onViewsChange?.(this.bodies)
  }
  getSurface(id: string) {
    return this.windows.get(owner(this.store.layout, id).id)!
  }
  get appearance() {
    return this.design
  }
  /** Repaint every open window without remounting panel content or editing the layout. */
  setAppearance(next?: Appearance) {
    this.moves.cancel()
    const simple =
      this.design?.background === next?.background &&
      !this.design?.components &&
      !next?.components &&
      !this.design?.group &&
      !next?.group
    this.design = next
    for (const surface of this.windows.values()) surface.repaint(simple)
  }
  setTheme(next: Theme) {
    this.theme = next
    for (const w of this.windows.values()) w.root.dataset.dexTheme = next
  }
  setKeymap(input: Partial<Keymap>) {
    this.shortcuts = keymap(input)
    for (const surface of this.windows.values()) refreshShortcuts(surface, this.shortcuts)
    this.options.onKeymap?.(this.keys)
  }
  setMode(mode: Mode, window = 'main') {
    this.windows.get(window)?.setMode(mode)
  }
  showShortcuts(window = 'main') {
    openKeys(this.windows.get(window) ?? this.main)
  }
  showMenu(id = this.store.layout.focus) {
    openMenu(this.getSurface(id), id)
  }
  showMove(id = this.store.layout.focus) {
    openDestination(this.getSurface(id), id)
  }
  issue(code: Issue, window?: Surface) {
    this.options.onIssue?.(code)
    ;(window ?? this.main)?.announce(this.labels[code])
  }
  run(command: Command, revision = this.store.revision) {
    const next = () => this.store.preview(command, revision)
    return this.transaction(next, () => this.store.dispatch(command, revision))
  }
  history(direction: 'undo' | 'redo') {
    return this.transaction(
      () => this.store.peek(direction),
      () => this.store.history(direction),
    )
  }
  private transaction(preview: () => Layout | undefined, commit: () => void, placement?: Placement) {
    const opened: Surface[] = []
    try {
      const next = preview()
      if (!next) return false
      for (const w of next.windows) {
        if (this.windows.has(w.id)) continue
        const popup = this.popup(w.id, placement)
        if (!popup) {
          for (const item of opened) this.remove(item)
          this.issue(
            this.supportsWindows ? 'blocked' : 'unavailable',
            placement?.source ?? this.getSurface(this.store.layout.focus),
          )
          return false
        }
        opened.push(popup)
      }
      commit()
      return true
    } catch (error) {
      for (const item of opened)
        if (!this.store.layout.windows.some((w) => w.id === item.id)) this.remove(item)
      if (!(error instanceof PanelError)) throw error
      this.issue(error.code, this.getSurface(this.store.layout.focus))
      return false
    }
  }
  select(id: string, focus = false) {
    if (this.store.layout.focus !== id) this.store.dispatch({ type: 'focus', id })
    if (focus) this.focus(id)
  }
  focus(id = this.store.layout.focus) {
    const s = this.getSurface(id)
    if (!s) return
    if (!s.doc.hasFocus()) s.win.focus()
    s.focusControl(s.tab(id))
  }
  private cyclePanes(forward: boolean, id?: string) {
    // A focused float comes to the front. Keep its traversal order independent of z-order.
    const panes = this.store.layout.windows.flatMap(({ id }) => {
      const surface = this.windows.get(id)
      if (!surface || surface.win.closed) return []
      const { groups } = surface.projection
      const dock = groups.filter((g) => !g.floating)
      const floats = groups
        .filter((g) => g.floating)
        .sort((a, b) => (a.active < b.active ? -1 : a.active > b.active ? 1 : 0))
      return [...dock, ...floats]
    })
    if (!panes.length) return
    let at = panes.findIndex((g) => g.active === id)
    if (at < 0 && id) at = panes.findIndex((g) => g.tabs.includes(id))
    if (at < 0) at = forward ? -1 : 0
    const next = panes[(at + (forward ? 1 : -1) + panes.length) % panes.length]!
    const target = this.getSurface(next.active)
    if (id && target !== this.getSurface(id)) target.win.focus()
    if (target.sheet === next.active) this.focus(next.active)
    else this.select(next.active, true)
  }
  invoke(action: Action, id = this.store.layout.focus) {
    const s = this.getSurface(id)
    const list = s.ordered()
    const w = owner(this.store.layout, id)
    const at = list.indexOf(id)
    let changed = false
    switch (action) {
      case 'previousPane':
      case 'nextPane':
        this.cyclePanes(action === 'nextPane', id)
        return
      case 'previous':
      case 'next':
        this.select(list[(at + list.length + (action === 'next' ? 1 : -1)) % list.length]!, true)
        return
      case 'menu':
        this.showMenu(id)
        return
      case 'keys':
        this.showShortcuts(w.id)
        return
      case 'move':
        this.moves.keyboard(id)
        return
      case 'resize':
        s.focusResize(id)
        return
      case 'toggleGroup': {
        const type = s.groupAction(id)
        if (type === 'expand' && s.preview.id === id) return s.preview.pin(id)
        if (type) changed = this.run({ type, id })
        break
      }
      case 'splitRight':
      case 'splitBelow':
        changed = this.run({ type: 'split', id, axis: action === 'splitRight' ? 'x' : 'y' })
        if (changed && s.mode !== 'auto') s.setMode('auto')
        break
      case 'clone':
      case 'closeCopy':
        changed = this.run({ type: action, id })
        break
      case 'undo':
      case 'redo':
        changed = this.history(action)
        break
      case 'extract':
        changed = this.run({ type: 'extract', id, window: 'window-' + uuid() })
        break
      case 'gather':
        changed = this.run({ type: 'gather' })
        break
      case 'floating':
        if (s.projection.compact) {
          this.issue('unavailable', s)
          return
        }
        changed = this.run(
          w.floats.some((f) => f.id === id)
            ? { type: 'place', id, window: w.id, zone: 'stack' }
            : { type: 'float', id, frame: { x: 0.16, y: 0.13, w: 0.56, h: 0.58 } },
        )
        break
    }
    if (changed) this.focus()
  }
  key(s: Surface, e: KeyboardEvent) {
    if (e.defaultPrevented || e.isComposing || e.getModifierState('AltGraph')) return
    if (this.moves.key(e)) return
    if (e.key === 'Escape') {
      if (s.abortGesture) s.abortGesture()
      else if (s.menu) s.closeMenu(true)
      else if (s.preview.id) s.preview.close(true)
      else if (s.sheet) s.showSheet()
      else if (s.mode === 'focus') s.toggleFocus()
      else return
      e.preventDefault()
      return
    }
    const combo = binding(e)
    if (!combo) return
    const action = actions.find((a) => this.shortcuts[a] === combo)
    if (!action) return
    const moving = s.doc.activeElement === s.guide ? s.root.dataset.moving : undefined
    const current = moving ?? s.keyboardPanel()
    if (action === 'toggleGroup' && (!current || !s.groupAction(current))) return
    if (!allowsViewAction(this.store, action, current)) return
    e.preventDefault()
    e.stopPropagation()
    if (e.repeat && !['next', 'previous', 'nextPane', 'previousPane'].includes(action)) return
    if (moving) this.focus(moving)
    s.closeMenu(true)
    if (current) this.invoke(action, current)
    else if (action === 'previousPane' || action === 'nextPane') this.cyclePanes(action === 'nextPane')
    else if (action === 'gather' || action === 'keys' || action === 'undo' || action === 'redo')
      this.invoke(action)
  }
  destroy() {
    this.closing = true
    this.moves.cancel()
    for (const fn of this.cleanups.splice(0).reverse()) fn()
    for (const release of this.releases.values()) release()
    this.releases.clear()
    this.closeChildren()
    this.main?.destroy()
    this.windows.clear()
    for (const body of this.bodies.values()) body.remove()
    this.bodies.clear()
  }
  private attach(root: HTMLElement, id: string, name: string) {
    root.dataset.dexTheme = this.theme
    for (const [k, v] of Object.entries(this.options.tokens ?? {}))
      if (k.startsWith('--dx-')) root.style.setProperty(k, v)
    const s = new Surface(this, root, id, name)
    this.windows.set(id, s)
    try {
      s.skin.configure(this.design)
    } catch (error) {
      s.destroy()
      this.windows.delete(id)
      throw error
    }
    return s
  }
  private popup(id: string, placement?: Placement) {
    if (!this.supportsWindows) return
    const source = placement?.source ?? this.main
    const { width, height } = placement ?? { width: 900, height: 680 }
    let features = 'popup,resizable=yes,width=' + width + ',height=' + height
    if (placement) features += popupPosition(placement)
    const w = source.win.open('', '_blank', features)
    if (!w || w.closed) return
    try {
      const doc = w.document,
        name = this.labels.window + ' ' + (++this.serial + 1)
      doc.title = [this.options.title ?? this.main.doc.title, name].join(' · ')
      doc.documentElement.lang = this.main.doc.documentElement.lang
      doc.documentElement.dir = this.main.doc.documentElement.dir
      for (const style of this.main.doc.querySelectorAll('style,link[rel=stylesheet]')) {
        doc.head.append(doc.importNode(style, true))
      }
      const root = el(doc, 'div', 'dx-satellite')
      // Before the copied stylesheets load, measuring the frames as part of their own
      // container would double its height on each resize. Reserve the viewport instead.
      root.style.contain = 'size'
      root.style.containIntrinsicHeight = '100dvh'
      doc.body.className = 'dx-popout'
      doc.body.append(root)
      const s = this.attach(root, id, name)
      s.chrome.toggleAttribute('data-pointer', source.chrome.hasAttribute('data-pointer'))
      this.options.onWindow?.(doc, id)
      if (w.closed) {
        this.remove(s)
        return
      }
      if (placement) alignPopup(s, placement)
      w.addEventListener('pagehide', () => this.lost(s), { once: true })
      if (!this.interval)
        this.interval = this.main.win.setInterval(() => {
          for (const surface of this.windows.values()) if (surface.win.closed) this.lost(surface)
        }, 600)
      return s
    } catch (error) {
      this.windows.delete(id)
      w.close()
      throw error
    }
  }
  private lost(s: Surface) {
    if (this.closing || this.windows.get(s.id) !== s) return
    this.moves.cancel()
    if (this.store.layout.windows.some((w) => w.id === s.id)) {
      this.store.dispatch({ type: 'recover', window: s.id })
      this.focus()
    } else this.remove(s)
  }
  private remove(s: Surface) {
    this.windows.delete(s.id)
    s.destroy()
    if (!s.win.closed) s.win.close()
    if (this.windows.size <= 1 && this.interval) {
      this.main.win.clearInterval(this.interval)
      this.interval = undefined
    }
  }
  private closeChildren() {
    for (const s of this.windows.values()) if (s.id !== 'main') this.remove(s)
  }
  private sync(focusOnly = false) {
    const { layout } = this.store
    const orphan = layout.windows.find((w) => !this.windows.has(w.id))
    if (orphan) {
      this.store.dispatch({ type: 'recover', window: orphan.id })
      return
    }
    this.moves.cancel()
    for (const w of layout.windows) {
      const s = this.windows.get(w.id)!
      for (const id of tabs(w)) {
        const body = this.bodies.get(id)!
        if (body.parentElement !== s.root) s.root.append(body)
      }
      s.render(focusOnly)
    }
    for (const s of this.windows.values()) if (!layout.windows.some((w) => w.id === s.id)) this.remove(s)
  }
}

import type { Divider, Group } from '@dexagonal/panels'
import { button, el, symbol } from './elements.js'
import { reveal } from './tab-strip.js'
import { doubleClick, splitter, floatControl } from './gesture.js'
import type { Surface } from './surface.js'
import { ariaBinding } from './shortcuts.js'
import { openMenu, chooseCompanion } from './menu.js'

import { paint, styleTab } from './material.js'

let initials: Intl.Segmenter | undefined

function tab(s: Surface, id: string, active: boolean, bottom: boolean, group?: Group) {
  const { doc, host } = s,
    view = host.view(id)
  const g = group ?? s.group(id) ?? s.projection.groups[0]!
  const style = s.skin.resolve(g, id)
  const collapse = g.collapsed ? style.collapse : undefined
  const b = button(doc, view.title, bottom ? 'dx-nav-tab' : 'dx-tab', () => {
    if (s.sheet) s.showSheet()
    if (bottom && s.mode === 'compare' && s.companion === id) s.companion = s.active()
    if (g.collapsed) s.preview.activate(b, g, collapse?.click ?? 'expand')
    else host.select(id, !bottom)
    if (bottom) s.focusControl(doc.getElementById(b.id))
  })
  b.setAttribute('role', 'tab')
  b.setAttribute('aria-selected', String(active))
  b.tabIndex = active ? 0 : -1
  b.dataset.tab = id
  b.id = host.prefix + id + (bottom ? '-nav' : '-tab')
  b.setAttribute('aria-controls', host.bodies.get(id)!.id)
  styleTab(b, style)
  const icon = collapse?.tabs === 'labels' ? null : view.icon?.(doc)
  if (icon) b.append(icon)
  if (collapse?.tabs === 'icons') {
    b.classList.add('dx-icon-tab')
    b.style.paddingInline = ''
    if (!icon) {
      initials ??= new Intl.Segmenter()
      b.append(initials.segment(view.title.trimStart()).containing(0)?.segment ?? '?')
    }
  } else b.append(el(doc, 'span', 'dx-title', view.title))
  if (g.collapsed && collapse?.hover && collapse.hover !== 'none') s.preview.hover(b, g, collapse)
  b.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    openMenu(s, id)
  })
  b.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'Tab' && !e.shiftKey && s.preview.id === id) {
      e.preventDefault()
      s.focusControl(host.bodies.get(id)!)
      return
    }
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault()
      openMenu(s, id)
      return
    }
    const list = [...b.parentElement!.querySelectorAll<HTMLButtonElement>('[role=tab]')]
    const at = list.indexOf(b)
    const vertical = group?.collapsed === 'x'
    const index = (
      {
        Home: 0,
        End: list.length - 1,
        [vertical ? 'ArrowDown' : 'ArrowRight']: at + 1,
        [vertical ? 'ArrowUp' : 'ArrowLeft']: at - 1,
      } as Record<string, number>
    )[e.key]
    if (index === undefined) return
    e.preventDefault()
    const next = list[(index + list.length) % list.length]!
    if (g.collapsed) {
      s.focusControl(next)
      reveal(next, b.parentElement!)
    }
    next.click()
  })
  const policy = host.store.policy(id)!
  const source = style.dragHandle?.source ?? 'all'
  s.skin.part('tab', b, id, active, view.title)
  if (
    !g.collapsed &&
    policy.move !== false &&
    policy.drag !== false &&
    (source === 'all' || source === 'tabs')
  )
    host.moves.enable(b, s, id, bottom)
  return b
}

export function addGroup(s: Surface, g: Group, index: number) {
  const { doc, host, labels } = s,
    id = g.active
  const policy = host.store.policy(id)!
  const group = el(doc, 'div', 'dx-group')
  group.dataset.group = id
  group.dataset.floating = String(g.floating)
  group.dataset.active = String(host.store.layout.focus === id)
  const header = el(doc, 'div', 'dx-header')
  const list = el(doc, 'div', 'dx-tabs')
  list.setAttribute('role', 'tablist')
  list.setAttribute('aria-label', host.view(id).title)
  const sheet = g.floating && s.projection.compact
  const style = s.skin.resolve(g)
  const { visible = true, position = 'left', source = 'all' } = style.dragHandle ?? {}
  paint(group, header, list, style)
  if (style.effects?.hoverGlow !== undefined) s.skin.trackHover(group, host.bodies.get(id)!)
  if (sheet && style.header?.position === 'hidden') group.dataset.header = 'top'
  const grip = symbol(doc, 'grip', labels.drag, () => host.showMove(id))
  grip.classList.add('dx-grip')
  grip.id = host.prefix + id + '-grip'
  if (policy.move !== false && policy.drag !== false && !sheet && !g.collapsed) {
    const titleBar = el(doc, 'div', 'dx-title-space')
    titleBar.setAttribute('aria-hidden', 'true')
    const attach = (element: HTMLElement) => {
      if (g.floating) floatControl(s, element, id, g.rect, false)
      else host.moves.enable(element, s, id)
      header.append(element)
    }
    if (source === 'all' || source === 'title') {
      titleBar.addEventListener('click', () => host.select(id, true))
      attach(titleBar)
    }
    if (visible && (source === 'all' || source === 'handle')) {
      if (position === 'right') grip.style.order = '2'
      if (source === 'handle') grip.dataset.required = 'true'
      s.skin.part('dragHandle', grip, id, true, labels.drag)
      attach(grip)
    }
  }
  for (const t of s.projection.compact ? [id] : g.tabs) list.append(tab(s, t, t === id, false, g))
  if (g.collapsed === 'x') list.setAttribute('aria-orientation', 'vertical')
  s.strips.observe(list, host.store.layout.focus)
  header.append(list)
  if (g.collapsed) {
    group.dataset.collapsed = g.collapsed
    group.dataset.header = 'top'
    header.style.paddingInline = ''
    header.append(expandControl(s, id))
  } else if (sheet) header.append(symbol(doc, 'dismiss', labels.dismiss, () => s.showSheet()))
  else {
    const tools = el(doc, 'div', 'dx-tools')
    if (
      s.projection.compact &&
      s.mode !== 'focus' &&
      s.projection.groups.length === 1 &&
      s.ordered().length > 1
    )
      tools.append(symbol(doc, 'sheet', labels.sheet, () => chooseCompanion(s, id)))
    if (
      !s.projection.compact &&
      policy.move !== false &&
      policy.transfer !== false &&
      host.supportsWindows
    )
      tools.append(symbol(doc, 'extract', labels.extract, () => host.invoke('extract', id)))
    const restore = s.mode === 'focus'
    if (!s.projection.compact || restore)
      tools.append(
        symbol(doc, restore ? 'restore' : 'maximize', restore ? labels.restore : labels.maximize, () =>
          s.toggleFocus(id),
        ),
      )
    const menu = symbol(doc, 'menu', labels.menu + ' · ' + host.view(id).title, () =>
      s.menu?.dataset.owner === id ? s.closeMenu(true) : openMenu(s, id, menu),
    )
    if (host.keys.menu) menu.setAttribute('aria-keyshortcuts', ariaBinding(host.keys.menu))
    menu.setAttribute('aria-haspopup', 'menu')
    menu.setAttribute('aria-expanded', 'false')
    menu.addEventListener('keydown', (event) => {
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        !['ArrowUp', 'ArrowDown'].includes(event.key)
      )
        return
      event.preventDefault()
      openMenu(s, id, menu, event.key === 'ArrowUp')
    })
    tools.append(menu)
    s.skin.part('actions', tools, id, true, labels.menu)
    header.append(tools)
  }
  group.append(header)
  if (!g.collapsed) s.skin.part('header', header, id, true, host.view(id).title)
  if (host.appearance?.components?.surface) {
    const layer = el(doc, 'div', 'dx-surface-layer')
    layer.inert = true
    layer.setAttribute('aria-hidden', 'true')
    group.append(layer)
    s.skin.part('surface', layer, id)
  }
  let corner: HTMLButtonElement | undefined
  if (g.floating && !sheet && policy.resize !== false) {
    const b = button(doc, labels.size + ' ' + host.view(id).title, 'dx-corner', () => {})
    b.id = host.prefix + id + '-corner'
    b.dataset.for = id
    floatControl(s, b, id, g.rect, true)
    s.chrome.append(b)
    corner = b
  }
  if (sheet && index > 0) {
    const dim = button(doc, labels.dismiss, 'dx-scrim', () => s.showSheet())
    s.chrome.append(dim)
  }
  s.chrome.append(group)
  return { group, header, corner, style, body: host.bodies.get(id)!, bar: 0, inset: 0 }
}

function expandControl(s: Surface, id: string, divider = false) {
  const expand = () => s.host.invoke('toggleGroup', id)
  let b
  if (divider) {
    b = button(s.doc, s.labels.expand + ' · ' + s.host.view(id).title, 'dx-divider', (e) => {
      // Assistive technology and keyboard clicks have no pointer click count.
      if (!e.detail) expand()
    })
    doubleClick(b, expand)
  } else b = symbol(s.doc, 'expand', s.labels.expand, expand)
  b.setAttribute('aria-expanded', 'false')
  b.setAttribute('aria-controls', s.host.bodies.get(id)!.id)
  return b
}

export function addDivider(s: Surface, d: Divider) {
  const folded = !d.enabled && d.toggle
  let b
  if (folded) b = expandControl(s, folded, true)
  else {
    b = el(s.doc, 'div', 'dx-divider')
    b.tabIndex = d.enabled ? 0 : -1
    const percent = (n: number) => String(Math.round((n / d.span) * 100))
    b.setAttribute('role', 'separator')
    b.setAttribute('aria-orientation', d.axis === 'x' ? 'vertical' : 'horizontal')
    b.setAttribute('aria-label', s.labels.resize)
    b.setAttribute('aria-valuemin', percent(d.low))
    b.setAttribute('aria-valuemax', percent(d.high))
    b.setAttribute('aria-valuenow', percent(d.offset))
    b.setAttribute('aria-disabled', String(!d.enabled))
    b.title = d.enabled ? s.labels.resizeGuide : s.labels.resizeDisabled
    if (d.enabled) splitter(s, b, d)
  }
  b.dataset.axis = d.axis
  b.dataset.path = d.path
  b.id = s.host.prefix + s.id + '-separator-' + d.path
  if (s.host.appearance?.components?.divider)
    s.skin.part('divider', b, s.active() ?? '', d.enabled, folded ? s.labels.expand : s.labels.resize)
  s.chrome.append(b)
  return b
}

export function addSwitcher(s: Surface, ids: string[]) {
  const nav = el(s.doc, 'div', 'dx-switcher')
  nav.setAttribute('role', 'tablist')
  nav.setAttribute('aria-label', s.name)
  const active = s.active()
  for (const id of ids) nav.append(tab(s, id, id === active, true))
  s.strips.observe(nav, s.host.store.layout.focus)
  s.chrome.append(nav)
}

import { owner, type PanelStore, type Zone } from '@dexagonal/panels'
import { button, el, symbol } from './elements.js'
import {
  actions,
  ariaBinding,
  binding,
  defaults,
  display,
  validateBinding,
  type Action,
  type Keymap,
} from './shortcuts.js'
import { destinations } from './move.js'
import type { Surface } from './surface.js'

export function dialog(s: Surface, title: string) {
  const { doc, labels } = s
  s.closeMenu()
  const node = el(doc, 'dialog', 'dx-dialog')
  node.setAttribute('aria-label', title)
  const top = el(doc, 'header', 'dx-dialog-top')
  top.append(
    el(doc, 'strong', '', title),
    symbol(doc, 'dismiss', labels.dismiss, () => node.close()),
  )
  node.append(top)
  s.root.append(node)
  node.addEventListener('close', () => node.remove(), { once: true })
  node.addEventListener('click', (e) => {
    if (e.target !== node) return
    const r = node.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      node.close()
  })
  return node
}

function shortcutHint(row: HTMLElement, combo: string) {
  const hint = row.querySelector('kbd')
  if (!combo) {
    row.removeAttribute('aria-keyshortcuts')
    hint?.remove()
    return
  }
  row.setAttribute('aria-keyshortcuts', ariaBinding(combo))
  if (hint) hint.textContent = display(combo)
  else row.append(el(row.ownerDocument, 'kbd', '', display(combo)))
}

export function refreshShortcuts(s: Surface, keys: Keymap) {
  for (const trigger of s.chrome.querySelectorAll('[data-action=menu]')) {
    if (keys.menu) trigger.setAttribute('aria-keyshortcuts', ariaBinding(keys.menu))
    else trigger.removeAttribute('aria-keyshortcuts')
  }
  for (const row of s.menu?.querySelectorAll<HTMLElement>('[data-shortcut]') ?? [])
    shortcutHint(row, keys[row.dataset.shortcut as Action])
  for (const b of s.root.querySelectorAll<HTMLElement>(
    ':scope > .dx-dialog .dx-key[aria-pressed=false]',
  ))
    b.textContent = display(keys[b.dataset.key as Action]) || s.labels.unbound
}

export function allowsViewAction(store: PanelStore, action: Action, id?: string) {
  switch (action) {
    case 'splitRight':
    case 'splitBelow':
    case 'clone': {
      if (!id || !store.policy(id)?.[action === 'clone' ? 'clone' : 'split']) return false
      return !owner(store.layout, id).floats.some((f) => f.id === id)
    }
    case 'closeCopy':
      return !!id && store.source(id) !== id
    default:
      return true
  }
}

export function openMenu(s: Surface, id: string, trigger?: HTMLElement, last = false) {
  s.refreshSize()
  const { doc, host, labels } = s
  const p = host.store.policy(id)!,
    current = owner(host.store.layout, id)
  const menu = el(doc, 'div', 'dx-menu')
  menu.setAttribute('role', 'menu')
  menu.setAttribute('aria-label', labels.menu)
  const row = (text: string, fn: () => void, key?: Action) => {
    const b = button(doc, text, 'dx-row', () => {
      s.closeMenu(true)
      fn()
    })
    b.setAttribute('role', 'menuitem')
    b.append(el(doc, 'span', '', text))
    if (key) {
      b.dataset.shortcut = key
      shortcutHint(b, host.keys[key])
    }
    menu.append(b)
    return b
  }
  const title = host.view(id).title
  menu.append(el(doc, 'strong', 'dx-menu-title', title))
  if (p.move !== false) {
    row(labels.move + '…', () => openDestination(s, id), 'move')
    if (!s.projection.compact && (p.float !== false || current.floats.some((f) => f.id === id)))
      row(
        current.floats.some((f) => f.id === id) ? labels.dock : labels.float,
        () => host.invoke('floating', id),
        'floating',
      )
    if (host.supportsWindows && p.transfer !== false) {
      row(labels.extract, () => host.invoke('extract', id), 'extract')
      for (const w of host.windows.values()) {
        if (w.id === s.id) continue
        row(labels.transfer + ' · ' + w.name, () => {
          if (host.run({ type: 'place', id, window: w.id, zone: 'stack' })) host.focus()
        })
      }
    }
    if (s.projection.compact) {
      const ids = s.ordered(),
        at = ids.indexOf(id)
      if (at > 0)
        row(labels.before + ' ' + host.view(ids[at - 1]!).title, () => s.reorder(id, ids[at - 1]!))
      if (at + 1 < ids.length)
        row(labels.after + ' ' + host.view(ids[at + 1]!).title, () => s.reorder(id, ids[at + 1]!, true))
    }
  }
  if (host.windows.size > 1) row(labels.gather, () => host.invoke('gather', id), 'gather')
  const action = s.groupAction(id)
  if (action) row(labels[action], () => host.invoke('toggleGroup', id), 'toggleGroup')
  for (const key of ['splitRight', 'splitBelow', 'clone', 'closeCopy'] as const)
    if (allowsViewAction(host.store, key, id)) row(labels[key], () => host.invoke(key, id), key)
  menu.append(el(doc, 'hr', ''))
  row(s.mode === 'focus' ? labels.restore : labels.maximize, () => s.toggleFocus(id))
  if (s.mode !== 'auto') row(labels.auto, () => s.setMode('auto'))
  if (!s.projection.compact || s.mode === 'compare')
    row(labels.single, () => {
      host.select(id)
      s.setMode('single')
    })
  if (s.ordered().length > 1 && s.root.clientWidth >= 336)
    row(labels.compare + '…', () => chooseCompanion(s, id, true))
  menu.append(el(doc, 'hr', ''))
  for (const action of ['previousPane', 'nextPane'] as const)
    row(labels[action], () => host.invoke(action, id), action)
  if (host.options.onConfigure)
    row(labels.configure + '…', () => host.options.onConfigure?.(host.store.source(id)))
  row(labels.keys, () => openKeys(s), 'keys')
  const tab = s.tab(id)
  const header = tab?.closest<HTMLElement>('.dx-header')
  const nav = s.doc.getElementById(host.prefix + id + '-nav')
  const anchor = header?.offsetHeight
    ? (header.querySelector<HTMLElement>('[data-action=menu]') ?? tab)
    : (nav ?? host.bodies.get(id))
  s.popup(menu, id, trigger && !trigger.isConnected ? (anchor ?? undefined) : trigger)
  s.skin.part('menu', menu, id, true, title)
  const position = () => {
    const bounds = s.root.getBoundingClientRect()
    const r = anchor?.getBoundingClientRect() ?? bounds
    const { offsetWidth: width, offsetHeight: height } = menu
    // A workspace can extend below the fold. Use the visible part for placement.
    const bottom = Math.min(bounds.bottom, s.win.innerHeight) - 2
    const top = Math.max(bounds.top, 0) + 2
    const below = (header?.offsetHeight || anchor === nav ? r.bottom : r.top) + 4
    const above = r.top - height - 4
    const y = below + height > bottom && above >= top ? above : below
    const fit = Math.max(top, Math.min(bottom - height, y))
    menu.style.left =
      Math.max(2, Math.min(bounds.width - width - 2, r.right - bounds.left - width)) + 'px'
    menu.style.top = Math.min(bounds.height - height - 2, fit - bounds.top) + 'px'
  }
  position()
  if (host.appearance?.components?.menu) s.skin.observeMenu(menu, position)
  menuNavigation(s, menu, last)
}

function menuNavigation(s: Surface, menu: HTMLElement, last: boolean) {
  const buttons = () => [...menu.querySelectorAll<HTMLButtonElement>('button:enabled')]
  const items = buttons()
  const focus = (index: number) => {
    const item = items[(index + items.length) % items.length]
    if (!item) return
    for (const b of items) b.tabIndex = b === item ? 0 : -1
    item.focus({ preventScroll: true })
    item.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  focus(last ? -1 : 0)
  menu.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
    items.splice(0, items.length, ...buttons())
    const index = items.indexOf(menu.ownerDocument.activeElement as HTMLButtonElement)
    let next: number
    switch (e.key) {
      case 'ArrowUp':
        next = index - 1
        break
      case 'ArrowDown':
        next = index + 1
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = items.length - 1
        break
      case 'Tab':
        next = index + (e.shiftKey ? -1 : 1)
        if (next < 0 || next >= items.length) {
          s.closeMenu(true)
          return
        }
        break
      default: {
        if (e.key.length !== 1 || e.key === ' ') return
        const match = [...items.slice(index + 1), ...items.slice(0, index + 1)].find((b) =>
          b.getAttribute('aria-label')?.toLocaleLowerCase().startsWith(e.key.toLocaleLowerCase()),
        )
        if (!match) return
        next = items.indexOf(match)
      }
    }
    e.preventDefault()
    focus(next)
  })
}

export function chooseCompanion(s: Surface, id: string, compare = false) {
  const { doc, host, labels } = s
  const node = dialog(s, compare ? labels.compare : labels.sheet)
  for (const other of s.ordered()) {
    if (other === id) continue
    const title = host.view(other).title
    const b = button(doc, title, 'dx-row', () => {
      node.close()
      host.select(id)
      if (compare) {
        s.companion = other
        s.setMode('compare')
      } else s.showSheet(other)
    })
    b.textContent = title
    if (compare)
      b.disabled =
        (host.store.policy(id)?.minWidth ?? 168) +
          (host.store.policy(other)?.minWidth ?? 168) +
          s.viewport.gap >
        s.viewport.width
    node.append(b)
  }
  node.showModal()
}

export function openDestination(s: Surface, id: string) {
  const { doc, host, labels } = s
  const node = dialog(s, labels.move + ' · ' + host.view(id).title)
  const list = destinations(host, id)
  const revision = host.store.revision
  const select = el(doc, 'select', 'dx-select')
  select.setAttribute('aria-label', labels.targetLabel)
  for (const [i, t] of list.entries()) {
    const opt = el(
      doc,
      'option',
      '',
      t.s.name + ' · ' + (t.target ? host.view(t.target).title : labels.whole),
    )
    opt.value = String(i)
    select.append(opt)
  }
  const choices = el(doc, 'div', 'dx-zones')
  const zones: Zone[] = ['top', 'left', 'stack', 'right', 'bottom', 'before', 'after']
  const redraw = () => {
    choices.replaceChildren()
    const dest = list[select.selectedIndex]
    if (!dest) return
    for (const zone of zones) {
      if (!dest.target && (zone === 'before' || zone === 'after')) continue
      const b = button(doc, labels[zone], 'dx-row', () => {
        node.close()
        if (host.run({ type: 'place', id, window: dest.s.id, target: dest.target, zone }, revision))
          host.focus()
      })
      b.textContent = labels[zone]
      b.dataset.zone = zone
      choices.append(b)
    }
  }
  select.addEventListener('change', redraw)
  if (list.length) node.append(el(doc, 'span', 'dx-hint', labels.targetLabel), select, choices)
  else node.append(el(doc, 'span', 'dx-hint', labels.unavailable))
  redraw()
  if (host.supportsWindows && host.store.policy(id)?.transfer !== false) {
    const b = button(doc, labels.extract, 'dx-row dx-highlight', () => {
      node.close()
      host.invoke('extract', id)
    })
    b.textContent = labels.extract
    node.append(b)
  }
  node.showModal()
}

export function openKeys(s: Surface) {
  const { host, doc, labels } = s
  const node = dialog(s, labels.keys)
  let capture: Action | undefined
  const hint = el(doc, 'p', 'dx-hint', labels.bindingHint)
  const feedback = el(doc, 'div', 'dx-warning')
  feedback.setAttribute('role', 'status')
  const rows = el(doc, 'div', 'dx-bindings')
  const redraw = () => {
    rows.replaceChildren()
    for (const action of actions) {
      const row = el(doc, 'div', 'dx-binding')
      const text = labels[action]
      const b = button(doc, text, 'dx-key', () => {
        capture = capture === action ? undefined : action
        feedback.textContent = ''
        redraw()
        rows.querySelector<HTMLButtonElement>('[data-key="' + action + '"]')?.focus()
      })
      b.textContent = capture === action ? labels.record : display(host.keys[action]) || labels.unbound
      b.dataset.key = action
      b.setAttribute('aria-pressed', String(capture === action))
      const clear = symbol(doc, 'dismiss', labels.clear + ' · ' + text, () => set(action, ''))
      row.append(el(doc, 'span', '', text), b, clear)
      rows.append(row)
    }
  }
  const set = (action: Action, value: string) => {
    const error = validateBinding(host.keys, action, value)
    if (error) {
      feedback.textContent = labels[error]
      return
    }
    host.setKeymap({ ...host.keys, [action]: value })
    capture = undefined
    feedback.textContent = ''
    redraw()
    rows.querySelector<HTMLButtonElement>('[data-key="' + action + '"]')?.focus()
  }
  node.addEventListener('keydown', (e) => {
    if (!capture || e.isComposing || e.getModifierState('AltGraph')) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') {
      const canceled = capture
      capture = undefined
      feedback.textContent = ''
      redraw()
      rows.querySelector<HTMLButtonElement>('[data-key="' + canceled + '"]')?.focus()
      return
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      set(capture, '')
      return
    }
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return
    const value = binding(e)
    if (!value) feedback.textContent = labels.modifier
    else set(capture, value)
  })
  const reset = button(doc, labels.reset, 'dx-row dx-highlight', () => {
    host.setKeymap(defaults)
    capture = undefined
    feedback.textContent = ''
    redraw()
  })
  reset.textContent = labels.reset
  node.append(hint, rows, feedback, reset)
  redraw()
  node.showModal()
}

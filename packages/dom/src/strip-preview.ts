import type { Group } from '@dexagonal/panels'
import { limit, type CollapseStyle, type StripAction } from './appearance.js'
import { cleanup, el, rect, symbol } from './elements.js'
import { paint, placeBody } from './material.js'
import type { Surface } from './surface.js'

/** One transient preview per window. The original panel container never moves. */
export function stripPreview(s: Surface) {
  let current: string | undefined
  let sticky = false
  let timer = 0
  let release: ((visible?: Set<string>) => void) | undefined

  function close(restore = false, visible?: Set<string>) {
    // Dismissing a hover preview leaves keyboard focus in the current editor.
    const id = sticky ? current : undefined
    cancel()
    current = undefined
    sticky = false
    release?.(visible)
    release = undefined
    if (restore && id) s.focusControl(s.tab(id))
  }
  function pin(id: string, focus = true) {
    const { host } = s
    if (host.run({ type: 'expand', id, select: true }) && focus) host.focus(id)
  }
  const cancel = () => s.win.clearTimeout(timer)
  function leave() {
    cancel()
    if (!sticky && current) timer = s.win.setTimeout(() => close(), 180)
  }
  function hover(tab: HTMLElement, group: Group, style: CollapseStyle) {
    tab.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch' || e.buttons || sticky) return
      if (current === tab.dataset.tab) return cancel()
      close()
      timer = s.win.setTimeout(
        () => {
          if (tab.isConnected && !s.menu) activate(tab, group, style.hover!, true)
        },
        limit(style.hoverDelay, 300, 0, 5000),
      )
    })
    tab.addEventListener('pointerleave', leave)
  }

  function activate(tab: HTMLElement, group: Group, action: StripAction, hover = false) {
    const id = tab.dataset.tab!
    if (action === 'expand') return pin(id, !hover)
    if (action !== 'overlay' || !group.overlay) return
    if (current === id) {
      if (sticky) close(true)
      else sticky = !hover
      return
    }
    close()
    const { host, doc, labels } = s
    const panel = host.bodies.get(id)!
    const box = el(doc, 'div', 'dx-group dx-preview')
    const bar = el(doc, 'div', 'dx-header')
    const style = s.skin.resolve(group, id)
    paint(box, bar, bar, style)
    box.dataset.header = 'top'
    box.dataset.floating = 'true'
    box.dataset.for = id
    bar.append(
      el(doc, 'span', 'dx-title', host.view(id).title),
      symbol(doc, 'pin', labels.pin, () => pin(id)),
      symbol(doc, 'dismiss', labels.dismiss, () => close(true)),
    )
    box.append(bar)
    rect(box, group.overlay)
    box.style.zIndex = '1800'
    s.chrome.append(box)
    const z = panel.style.zIndex
    panel.style.zIndex = '1801'
    const halo = placeBody(box, panel, group.overlay, style, bar.offsetHeight, new Map())
    current = id
    sticky = !hover
    panel.hidden = false
    const outside = (e: Event) => {
      const target = e.target as Node
      if (tab.contains(target)) return
      if (box.contains(target) || panel.contains(target)) {
        cancel()
        sticky = true
      } else close()
    }
    const off = [
      cleanup(doc, 'pointerdown', outside, true),
      cleanup(doc, 'focusin', outside, true),
      ...[panel, box].flatMap((node) => [
        cleanup(node, 'pointerenter', cancel),
        cleanup(node, 'pointerleave', leave),
      ]),
    ]
    release = (visible) => {
      for (const fn of off) fn()
      halo?.remove()
      box.remove()
      // Another window may already have adopted and positioned the live body.
      if (panel.parentElement !== s.root) return
      panel.style.zIndex = z
      if (visible?.has(id)) return
      panel.hidden = true
      host.options.onVisibility?.(id, false, s.id)
    }
    host.options.onVisibility?.(id, true, s.id)
    if (!hover) s.focusControl(tab)
  }
  return {
    get id() {
      return current
    },
    activate,
    hover,
    close,
    pin,
  }
}

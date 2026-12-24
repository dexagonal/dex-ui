import { useLayoutEffect, useRef, useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Appearance, PanelComponents, PartContext, PartName } from '@dexagonal/panels-dom'

export interface ComponentProps extends PartContext {
  /** Render these children to retain the built-in controls and their gestures. */
  children: ReactNode
}
export type Components = Partial<Record<Capitalize<PartName>, ComponentType<ComponentProps>>>
interface Entry {
  key: number
  Component: ComponentType<ComponentProps>
  context: PartContext
  target: HTMLElement
  nodes: Node[]
  focus?: HTMLElement
}

/** Own only the slot. The workspace owns the semantic control and its event handlers. */
function BuiltIn({ entry }: { entry: Entry }) {
  const mount = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const { element } = entry.context
    const focused = element.ownerDocument.activeElement
    if (focused && focused !== element && element.contains(focused)) entry.focus = focused as HTMLElement
    mount.current?.append(...entry.nodes)
  }, [entry])
  return <span className="dx-slot" ref={mount} />
}
function Portal({ entry }: { entry: Entry }) {
  const { Component, context, target } = entry
  useLayoutEffect(() => {
    const { element } = context
    const focused =
      entry.focus ??
      (element.contains(element.ownerDocument.activeElement)
        ? (element.ownerDocument.activeElement as HTMLElement)
        : null)
    element.replaceChildren(target)
    if (focused) {
      const next = element.contains(focused)
        ? focused
        : (element.querySelector<HTMLElement>('button:enabled') ??
          (element.dataset.part === 'header' ? context.host.bodies.get(context.id) : null))
      next?.focus({ preventScroll: true })
    }
    entry.focus = undefined
  }, [context, target, entry])
  return createPortal(
    <Component {...context}>
      <BuiltIn entry={entry} />
    </Component>,
    target,
  )
}

/** A single React tree preserves context even when a panel moves between documents. */
export class ComponentSlots {
  #entries = new Map<number, Entry>()
  #revision = 0
  #next = 0
  #listeners = new Set<() => void>()
  subscribe = (notify: () => void) => {
    this.#listeners.add(notify)
    return () => {
      this.#listeners.delete(notify)
    }
  }
  snapshot = () => this.#revision
  #update() {
    ++this.#revision
    for (const notify of this.#listeners) notify()
  }
  bind(appearance?: Appearance, components?: Components): Appearance | undefined {
    if (!components) return appearance
    const parts: PanelComponents = { ...appearance?.components }
    for (const [name, Component] of Object.entries(components)) {
      if (!Component) continue
      const part = (name[0]!.toLowerCase() + name.slice(1)) as PartName
      parts[part] = (context) => {
        const { element } = context
        const target = element.ownerDocument.createElement('span')
        target.className = 'dx-slot'
        const key = ++this.#next
        this.#entries.set(key, {
          key,
          Component,
          context,
          target,
          nodes: Array.from(element.childNodes),
        })
        this.#update()
        return () => {
          this.#entries.delete(key)
          this.#update()
        }
      }
    }
    return { ...appearance, components: parts }
  }
  content() {
    return Array.from(this.#entries.values(), (entry) => <Portal entry={entry} key={entry.key} />)
  }
}
export function Chrome({ slots }: { slots: ComponentSlots }) {
  useSyncExternalStore(slots.subscribe, slots.snapshot, slots.snapshot)
  return slots.content()
}

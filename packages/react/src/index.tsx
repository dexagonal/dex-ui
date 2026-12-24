import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useCallback,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import type { PanelStore } from '@dexagonal/panels'
import { PanelWorkspace, type PanelOptions, type PanelView } from '@dexagonal/panels-dom'

import { Chrome, ComponentSlots, type Components } from './parts.js'
import type { Appearance } from '@dexagonal/panels-dom'
export type { Components, ComponentProps } from './parts.js'
export type ReactOptions = Omit<PanelOptions, 'panels'> & {
  panels: Record<string, Omit<PanelView, 'mount'>>
}
export interface PanelsProps {
  store: PanelStore
  /** Keep this object stable for the lifetime of the workspace. */
  options: ReactOptions
  className?: string
  appearance?: Appearance
  components?: Components
  children: (source: string, viewId: string) => ReactNode
}

/** Positions stable portal roots. Rendering application content remains React's responsibility. */
export const Panels = forwardRef<PanelWorkspace, PanelsProps>(function Panels(
  { store, options, className, children, appearance, components },
  ref,
) {
  const [slots] = useState(() => new ComponentSlots())
  const design = appearance ?? options.appearance
  const current = useRef({ design, components })
  useLayoutEffect(() => {
    if (current.current.design !== design || current.current.components !== components) {
      current.current = { design, components }
      host.current?.setAppearance(slots.bind(design, components))
    }
  }, [design, components, slots])
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<PanelWorkspace | null>(null)
  const [containers, setContainers] = useState<Map<string, HTMLElement>>()
  useLayoutEffect(() => {
    const panels = Object.fromEntries(
      Object.entries(options.panels).map(([id, view]) => [id, { ...view, mount: () => {} }]),
    )
    const workspace = new PanelWorkspace(root.current!, store, {
      ...options,
      panels,
      onViewsChange(views) {
        setContainers(new Map(views))
        options.onViewsChange?.(views)
      },
      appearance: slots.bind(current.current.design, current.current.components),
    })
    host.current = workspace
    return () => {
      workspace.destroy()
      host.current = null
    }
  }, [store, options, slots])
  useImperativeHandle(ref, () => host.current!, [store, options])
  return (
    <div ref={root} className={className}>
      <Chrome slots={slots} />
      {containers &&
        Array.from(containers, ([id, container]) =>
          createPortal(children(store.source(id), id), container, id),
        )}
    </div>
  )
})

export function usePanelLayout(store: PanelStore) {
  const subscribe = useCallback((fn: () => void) => store.subscribe(fn), [store])
  const read = () => store.layout
  return useSyncExternalStore(subscribe, read, read)
}

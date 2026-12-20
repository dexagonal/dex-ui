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

export type ReactOptions = Omit<PanelOptions, 'panels'> & {
  panels: Record<string, Omit<PanelView, 'mount'>>
}
export interface PanelsProps {
  store: PanelStore
  /** Keep this object stable for the lifetime of the workspace. */
  options: ReactOptions
  className?: string
  children: (id: string) => ReactNode
}

/** Positions stable portal roots. Rendering application content remains React's responsibility. */
export const Panels = forwardRef<PanelWorkspace, PanelsProps>(function Panels(
  { store, options, className, children },
  ref,
) {
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<PanelWorkspace | null>(null)
  const [containers, setContainers] = useState<Map<string, HTMLElement>>()
  useLayoutEffect(() => {
    const panels = Object.fromEntries(
      Object.entries(options.panels).map(([id, view]) => [id, { ...view, mount: () => {} }]),
    )
    const workspace = new PanelWorkspace(root.current!, store, { ...options, panels })
    host.current = workspace
    setContainers(workspace.bodies)
    return () => {
      workspace.destroy()
      host.current = null
    }
  }, [store, options])
  useImperativeHandle(ref, () => host.current!, [store, options])
  return (
    <div ref={root} className={className}>
      {containers &&
        Array.from(containers, ([id, container]) => createPortal(children(id), container, id))}
    </div>
  )
})

export function usePanelLayout(store: PanelStore) {
  const subscribe = useCallback((fn: () => void) => store.subscribe(fn), [store])
  const read = () => store.layout
  return useSyncExternalStore(subscribe, read, read)
}

import { useState } from 'react'
import type { Appearance } from '@dexagonal/panels-dom'
import { panelBackground, shaderBackground } from '@dexagonal/panels-dom/materials'
import type { Components } from '@dexagonal/panels-react'

const aurora: Appearance = {
  background: panelBackground(shaderBackground({ fps: 24 })),
  defaults: {
    material: { type: 'glass', opacity: 0.74, blur: 12, saturation: 1.35, highlight: 0.12 },
    shape: { type: 'continuous', size: 18 },
    border: { color: '#b8b9fc88', glowColor: '#9995ff91', innerGlow: 10, glow: 4 },
    header: { height: 48, padding: 8, weight: 650, separator: { visible: false } },
    tabs: { style: 'pill', gap: 4, padding: 10 },
    effects: { focusGlow: 16, hoverGlow: 12, dragGlow: 20 },
  },
  group: (g) => (g.tabs.length > 1 ? { header: { position: 'bottom' } } : undefined),
  panels: {
    controls: { dragHandle: { position: 'right' }, material: { type: 'acrylic', opacity: 0.8 } },
    scope: {
      shape: { type: 'chamfer', corners: [0, 20, 0, 20] },
      border: { width: 2, innerGlow: 20 },
      header: { padding: 14 },
    },
    library: { shape: { type: 'round', corners: [24, 8, 8, 24] } },
  },
  divider: { color: '#aca9ff', thickness: 3 },
  dropIndicator: { fill: '#818cf838', color: '#7564eb', radius: 16 },
}

const paper: Appearance = {
  defaults: {
    material: { type: 'solid' },
    shape: { type: 'square' },
    border: { width: 2, color: 'var(--dx-ink)', shadow: '3px 3px 0 var(--dx-ink)' },
    header: { height: 38, font: 'ui-monospace, monospace', size: 12, weight: 700 },
    tabs: { style: 'boxed', padding: 8 },
    dragHandle: { visible: false },
  },
}
const components: Components = {
  DragHandle: () => <span aria-hidden="true" className="lab-grip" />,
  Tab: ({ selected, children, compact }) => (
    <>
      {selected && !compact && <span className="lab-status" aria-hidden="true" />}
      {children}
    </>
  ),
}

export const backgrounds = {
  none: undefined,
  aurora: aurora.background,
  dusk: panelBackground('linear-gradient(130deg, #10274e, #bb498a 50%, #f6be67)'),
}

const styles = {
  standard: { appearance: undefined },
  aurora: { appearance: aurora, components },
  paper: { appearance: paper },
}
export type Preset = keyof typeof styles
export const nextStyle: Record<Preset, Preset> = {
  standard: 'aurora',
  aurora: 'paper',
  paper: 'standard',
}

const preview = new URLSearchParams(location.search || document.documentElement.dataset.preview)
const section = preview.get('edit')
export const initialSection = section === 'header' || section === 'frame' ? section : 'material'

export function useAppearance() {
  const [preset, setPreset] = useState<Preset>(() => {
    const requested = preview.get('appearance')
    return requested === 'aurora' || requested === 'paper' ? requested : 'standard'
  })
  const [appearance, setAppearance] = useState<Appearance | undefined>(styles[preset].appearance)
  const [editing, edit] = useState(() => preview.has('edit'))
  function cycle() {
    const next = nextStyle[preset]
    setPreset(next)
    setAppearance(styles[next].appearance)
  }
  return {
    preset,
    cycle,
    editing,
    edit,
    props: { ...styles[preset], appearance },
    editor: {
      value: appearance ?? {},
      change: setAppearance,
      reset: () => setAppearance(styles[preset].appearance),
    },
  }
}

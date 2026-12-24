import { useState } from 'react'
import { mergePanelStyles, type Appearance, type PanelStyle } from '@dexagonal/panels-dom'
import { backgrounds, initialSection } from './appearance.js'
import { choice, FrameFields, HeaderFields, MaterialFields, StripFields } from './appearanceFields.js'
import { Icon, panelIds } from './icons.js'
import { text } from './strings.js'
import './appearance.css'

const labels = text.edit
const targets = Object.fromEntries(panelIds.map((id) => [id, text[id]]))
const fields = { material: MaterialFields, frame: FrameFields, header: HeaderFields }

interface Props {
  value: Appearance
  change: (appearance: Appearance) => void
  focus: string
  select: (id: string) => void
  close: () => void
  reset: () => void
}
export function AppearanceEditor({ value, change, focus, select, close, reset }: Props) {
  const [id, choose] = useState(focus)
  const [section, show] = useState<keyof typeof fields>(initialSection)
  const Fields = fields[section]
  // Show explicit panel settings. "Automatic" lets the group choose the title bar position.
  const style = mergePanelStyles(value.defaults, value.panels?.[id])
  const patch = (next: PanelStyle) =>
    change({
      ...value,
      panels: {
        ...value.panels,
        [id]: { ...value.panels?.[id], ...next },
      },
    })
  const backdrop =
    value.background === backgrounds.aurora ? 'aurora' : value.background ? 'dusk' : 'none'
  function applyToAll() {
    const { collapse, ...frame } = style
    change({
      ...value,
      workspace: { ...value.workspace, collapse: { ...value.workspace?.collapse, ...collapse } },
      panels: Object.fromEntries(panelIds.map((target) => [target, frame])),
    })
  }
  return (
    <aside
      id="appearance-editor"
      className="lab-editor"
      aria-label={text.appearance}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          close()
        }
      }}
    >
      <header>
        <Icon name="brush" />
        <strong>{text.appearance}</strong>
        <button type="button" aria-label={text.dismiss} onClick={close}>
          <Icon name="close" />
        </button>
      </header>
      <div className="lab-fields">
        {choice(labels.target, targets, id, (next) => {
          choose(next)
          select(next)
        })}
        <div className="lab-sections" role="group" aria-label={text.appearance}>
          {(Object.keys(fields) as (keyof typeof fields)[]).map((key) => (
            <button type="button" key={key} aria-pressed={section === key} onClick={() => show(key)}>
              {labels.sections[key]}
            </button>
          ))}
        </div>
        <Fields style={style} change={patch} />
        {section === 'header' && <StripFields panel={id} value={value} change={change} />}
        {section === 'material' && (
          <div className="lab-wall">
            {choice(labels.backdrop, labels.backgrounds, backdrop, (key) =>
              change({ ...value, background: backgrounds[key] }),
            )}
            {backdrop === 'aurora' && (
              <label>
                {labels.motion}
                <input
                  type="checkbox"
                  role="switch"
                  checked={!value.reducedMotion}
                  onChange={(event) => change({ ...value, reducedMotion: !event.target.checked })}
                />
              </label>
            )}
          </div>
        )}
      </div>
      <footer>
        <button type="button" onClick={reset}>
          {labels.reset}
        </button>
        <button type="button" onClick={applyToAll}>
          {labels.apply}
        </button>
      </footer>
    </aside>
  )
}

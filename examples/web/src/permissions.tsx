import { useState, useRef, useImperativeHandle, forwardRef } from 'react'
import { type PanelStore } from '@dexagonal/panels'
import { Icon, panelIds, type PanelID } from './icons.js'
import { base } from './workspace.js'
import { text } from './strings.js'

export interface Configure {
  open: (id: string) => void
}
export const Permissions = forwardRef<Configure, { store: PanelStore }>(function Permissions(
  { store },
  ref,
) {
  const [id, choose] = useState<PanelID>('scope')
  const panel = useRef<HTMLDialogElement>(null)
  useImperativeHandle(
    ref,
    () => ({
      open: (key: string) => {
        choose(key as PanelID)
        if (!document.hasFocus()) window.focus()
        panel.current?.showModal()
      },
    }),
    [],
  )
  const rules = store.catalog[id]!
  const flags = Object.keys(text.policy) as Array<keyof typeof text.policy>
  return (
    <dialog className="lab-dialog permissions" ref={panel} aria-label={text.policies}>
      <header>
        <strong>{text.policies}</strong>
        <button type="button" aria-label={text.dismiss} onClick={() => panel.current?.close()}>
          <Icon name="close" />
        </button>
      </header>
      <p>{text.policyHint}</p>
      <select value={id} onChange={(e) => choose(e.target.value as PanelID)} aria-label={text.choose}>
        {panelIds.map((t) => (
          <option key={t} value={t}>
            {text[t]}
          </option>
        ))}
      </select>
      {flags.map((key) => (
        <label key={key}>
          {text.policy[key]}
          <input
            type="checkbox"
            role="switch"
            checked={rules[key] !== false}
            disabled={key !== 'move' && key !== 'resize' && rules.move === false}
            onChange={(e) =>
              store.configure({ ...store.catalog, [id]: { ...rules, [key]: e.target.checked } })
            }
          />
        </label>
      ))}
      {rules.move === false && <p>{text.lockHint}</p>}
      <div className="lab-dialog-actions">
        <button type="button" onClick={() => store.configure({ ...store.catalog, [id]: base[id]! })}>
          {text.restore}
        </button>
        <button type="button" className="lab-primary" onClick={() => panel.current?.close()}>
          {text.done}
        </button>
      </div>
    </dialog>
  )
})

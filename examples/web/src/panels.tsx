import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { Mini, Scope, Spectrum, tint } from './graphs.js'
import { Icon, type PanelID } from './icons.js'
import { load, persistent, save } from './storage.js'
import { text } from './strings.js'
import { params, presets, ranges, valid, value, type Signal } from './signals.js'

interface Instrument {
  signal: Signal
  set: (next: Signal) => void
}
interface LibraryProps extends Instrument {
  presets: Signal[]
  change: (list: Signal[]) => void
}

function Library({ signal, set, presets: extras, change }: LibraryProps) {
  const window = useRef<HTMLDialogElement>(null)
  const name = useRef<HTMLInputElement>(null)
  const choose = (s: Signal, i: number, custom = false) => {
    const chosen =
      signal.name === s.name && signal.color === s.color && params.every((p) => signal[p] === s[p])
    return (
      <div className="lab-entry" key={i} style={tint(s)}>
        <button type="button" className="lab-sample" aria-pressed={chosen} onClick={() => set(s)}>
          <div className="lab-thumb">
            <Mini signal={s} />
          </div>
          <span>
            <strong>{s.name}</strong>
            <small>{value('frequency', s.frequency)}</small>
          </span>
          {chosen && !custom && (
            <span className="lab-check">
              <Icon name="check" size={12} />
            </span>
          )}
        </button>
        {custom && (
          <button
            type="button"
            className="lab-remove"
            onClick={() => change(extras.filter((_, idx) => idx !== i))}
            aria-label={text.remove + ' ' + s.name}
          >
            <Icon name="close" />
          </button>
        )}
      </div>
    )
  }
  return (
    <div className="lab-library">
      <div className="lab-presets">
        <div className="lab-kicker">
          {text.signals}
          <span>{presets.length}</span>
        </div>
        {presets.map((s, i) => choose(s, i))}
        {extras.length > 0 && (
          <div className="lab-kicker">
            {text.own}
            <span>{extras.length}</span>
          </div>
        )}
        {extras.map((s, i) => choose(s, i, true))}
      </div>
      <button
        className="lab-button"
        type="button"
        onClick={() => {
          window.current!.showModal()
          name.current?.focus()
        }}
      >
        <Icon name="plus" />
        {text.add}
      </button>
      <dialog ref={window} className="lab-dialog" aria-label={text.add}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const input = name.current!,
              label = input.value.trim()
            if (!label) return
            const next = { ...signal, name: label }
            set(next)
            change([...extras, next])
            input.value = ''
            window.current?.close()
          }}
        >
          <strong>{text.add}</strong>
          <input required ref={name} placeholder={text.new} maxLength={40} aria-label={text.new} />
          <div className="lab-dialog-actions">
            <button type="button" onClick={() => window.current?.close()}>
              {text.cancel}
            </button>
            <button type="submit" className="lab-primary">
              {text.save}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  )
}

function Controls({ signal, set }: Instrument) {
  return (
    <div className="lab-controls" style={tint(signal)}>
      {params.map((p) => {
        const [min, max, step] = ranges[p]
        const label = value(p, signal[p])
        return (
          <label className="lab-param" key={p}>
            <span>
              {text.names[p]}
              <output>{label}</output>
            </span>
            <input
              aria-label={text.names[p]}
              aria-valuetext={label}
              type="range"
              min={min}
              max={max}
              step={step}
              value={signal[p]}
              style={{ '--value': ((signal[p] - min) / (max - min)) * 100 + '%' } as CSSProperties}
              onChange={(e) => set({ ...signal, [p]: e.target.valueAsNumber })}
            />
            <small>
              <span>{value(p, min)}</span>
              <span>{value(p, max)}</span>
            </small>
          </label>
        )
      })}
      <button className="lab-button" type="button" onClick={() => set(presets[signal.color]!)}>
        <Icon name="reset" size={15} />
        {text.reset}
      </button>
    </div>
  )
}

const savedNote = load('notes', '')
let draft = typeof savedNote === 'string' ? savedNote : ''
const readers = new Set<() => void>()
function subscribeNote(read: () => void) {
  readers.add(read)
  return () => readers.delete(read)
}
function Notes({ title }: { title: string }) {
  const note = useSyncExternalStore(subscribeNote, () => draft)
  return (
    <div className="lab-notes">
      <strong>{title}</strong>
      <textarea
        aria-label={text.notes}
        placeholder={text.note}
        value={note}
        onChange={(e) => {
          draft = e.target.value
          save('notes', draft)
          for (const read of readers) read()
        }}
      />
      <small>
        {persistent() ? text.stored : text.unsaved}
        <span>{note.length + ' ' + text.characters}</span>
      </small>
    </div>
  )
}

export function useSignal() {
  const [signal, set] = useState(() => {
    const s = load('signal', presets[0]!)
    return valid(s) ? s : presets[0]!
  })
  const [extras, change] = useState<Signal[]>(() => {
    const list = load<Signal[]>('presets', [])
    return Array.isArray(list) ? list.filter(valid) : []
  })
  useEffect(() => {
    save('signal', signal)
  }, [signal])
  useEffect(() => {
    save('presets', extras)
  }, [extras])
  const original = [...presets, ...extras].some(
    (s) => s.name === signal.name && params.every((p) => s[p] === signal[p]),
  )
  const title = original ? signal.name : text.custom
  return (id: string) => {
    switch (id as PanelID) {
      case 'scope':
        return <Scope signal={signal} title={title} />
      case 'controls':
        return <Controls signal={signal} set={set} />
      case 'library':
        return <Library signal={signal} set={set} presets={extras} change={change} />
      case 'spectrum':
        return <Spectrum signal={signal} />
      case 'notes':
        return <Notes title={title} />
    }
  }
}

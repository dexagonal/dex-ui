import { createRoot } from 'react-dom/client'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { walk, type PanelStore } from '@dexagonal/panels'
import { type PanelWorkspace } from '@dexagonal/panels-dom'
import { Panels, type ReactOptions } from '@dexagonal/panels-react'
import { Brand, Icon, views, type IconName } from './icons.js'
import { Permissions, type Configure } from './permissions.js'
import { useSignal } from './panels.js'
import { createStore, templates, identify, names, bindings, order, type Template } from './workspace.js'
import { useAppearance, nextStyle, type Preset } from './appearance.js'
import { AppearanceEditor } from './appearanceEditor.js'
import { StripFields } from './appearanceFields.js'
import { text } from './strings.js'
import { load, save } from './storage.js'
import '@dexagonal/panels-dom/style.css'
import './style.css'

interface HeaderProps {
  store: PanelStore
  host: RefObject<PanelWorkspace | null>
  settings: RefObject<Configure | null>
  dark: boolean
  toggle: () => void
  preset: Preset
  changeStyle: () => void
  editing: boolean
  edit: () => void
}
function Header({
  store,
  host,
  settings,
  dark,
  toggle,
  preset,
  changeStyle,
  editing,
  edit,
}: HeaderProps) {
  const [show, setShow] = useState(false)
  const tools = useRef<HTMLDivElement>(null)
  const current = identify(store.layout)
  const apply = (name: Template) => {
    if (host.current?.run({ type: 'restore', layout: templates[name] })) {
      host.current.setMode('auto')
      host.current.focus()
    }
  }
  useEffect(() => {
    if (!show) return
    const close = (e: Event) => {
      if (!tools.current?.contains(e.target as Node)) setShow(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShow(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [show])
  const action = (icon: IconName, label: string, fn: () => void, disabled = false) => (
    <button
      type="button"
      aria-label={label}
      aria-expanded={icon === 'brush' ? editing : undefined}
      aria-controls={icon === 'brush' && editing ? 'appearance-editor' : undefined}
      data-tool={icon}
      title={label}
      onClick={() => {
        setShow(false)
        fn()
      }}
      disabled={disabled}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  )
  return (
    <header className="lab-top">
      <Brand />
      <div className="lab-templates" role="group" aria-label={text.layout}>
        {names.map((name) => (
          <button
            type="button"
            key={name}
            onClick={() => apply(name)}
            aria-pressed={name === current}
            title={text[name]}
            aria-label={text[name]}
          >
            <Icon name={name} size={16} />
            <span>{text[name]}</span>
          </button>
        ))}
      </div>
      <div className="lab-tools" ref={tools}>
        <button
          type="button"
          className="lab-more"
          aria-label={text.more}
          aria-expanded={show}
          onClick={() => setShow(!show)}
        >
          <Icon name="more" size={22} />
        </button>
        <div className="lab-actions" data-open={show}>
          {action('undo', text.undo, () => host.current?.history('undo'), !store.canUndo)}
          {action('redo', text.redo, () => host.current?.history('redo'), !store.canRedo)}
          {action('reset', text.resetLayout, () => apply('studio'))}
          {store.layout.windows.length > 1 &&
            action('gather', text.gather, () => host.current?.invoke('gather'))}
          <i />
          {action('security', text.policies, () =>
            settings.current?.open(store.source(store.layout.focus)),
          )}
          {action('keyboard', text.keys, () => host.current?.showShortcuts())}
          {action('palette', text[nextStyle[preset]], changeStyle)}
          {action('brush', text.appearance, edit)}
          {action(dark ? 'sun' : 'moon', text.switchTheme, toggle)}
        </div>
      </div>
    </header>
  )
}

const store = createStore()
function App() {
  const design = useAppearance()
  const toggleEditor = () => {
    design.edit(!design.editing)
    requestAnimationFrame(() => {
      const selector = design.editing ? '.lab-tools [data-tool=brush], .lab-more' : '.lab-editor select'
      const controls = document.querySelectorAll<HTMLElement>(selector)
      Array.from(controls)
        .find((el) => el.offsetWidth)
        ?.focus()
    })
  }
  const host = useRef<PanelWorkspace>(null)
  const settings = useRef<Configure>(null)
  const [tearOff, setTearOff] = useState(() => load<Record<string, boolean>>('tearOff', {}) ?? {})
  const tearOffRules = useRef(tearOff)
  const [dark, setDark] = useState(
    () => load('dark', window.matchMedia('(prefers-color-scheme: dark)').matches) === true,
  )
  const options = useMemo<ReactOptions>(
    () => ({
      panels: views,
      allowTearOff: (id) => tearOffRules.current[id] !== false,
      title: text.title + ' · ' + text.lab,
      order: order(store.layout),
      keymap: bindings(),
      onKeymap: (keys) => save('keys', keys),
      onOrder: (ids, window) => {
        if (window === 'main') save('order', ids)
      },
      onConfigure: (id) => settings.current?.open(id),
      gap: 12,
    }),
    [],
  )
  useSyncExternalStore(
    useMemo(() => store.subscribe.bind(store), []),
    () => store.revision,
  )
  useEffect(() => {
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    host.current?.setTheme(dark ? 'dark' : 'light')
    save('dark', dark)
  }, [dark])
  const render = useSignal()
  const count = store.layout.windows.length
  let collapsed = false
  for (const w of store.layout.windows)
    walk(w.root, (n) => {
      if (n.kind === 'split' && n.collapsed) collapsed = true
    })
  return (
    <>
      <Header
        {...{
          store,
          host,
          settings,
          dark,
          preset: design.preset,
          editing: design.editing,
          edit: toggleEditor,
          changeStyle: design.cycle,
          toggle: () => setDark((v) => !v),
        }}
      />
      <main className="lab-workspace">
        <Panels ref={host} store={store} options={options} {...design.props}>
          {render}
        </Panels>
        {design.editing && (
          <AppearanceEditor
            {...design.editor}
            focus={store.source(store.layout.focus)}
            select={(id) => host.current?.select(id, false)}
            close={toggleEditor}
          />
        )}
      </main>
      <footer className="lab-bottom">
        {collapsed && !design.editing ? (
          <StripFields {...design.editor} />
        ) : (
          <span>
            <Icon name="move" size={15} />
            {text.changes}
          </span>
        )}
        <span>
          <Icon name="windows" size={15} />
          {Object.keys(views).length +
            Object.keys(store.layout.copies ?? {}).length +
            ' ' +
            text.panels +
            ' · ' +
            count +
            ' ' +
            (count === 1 ? text.window : text.windows)}
        </span>
      </footer>
      <Permissions
        ref={settings}
        store={store}
        tearOff={tearOff}
        onTearOff={(id, value) => {
          const rules = { ...tearOff, [id]: value }
          tearOffRules.current = rules
          setTearOff(rules)
          save('tearOff', rules)
        }}
      />
    </>
  )
}
createRoot(document.getElementById('lab')!).render(<App />)

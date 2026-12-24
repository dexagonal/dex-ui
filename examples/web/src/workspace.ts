import {
  PanelStore,
  parseLayout,
  stack,
  split,
  validate,
  workspace,
  type Catalog,
  type Layout,
  type Node,
} from '@dexagonal/panels'
import { keymap, type Keymap } from '@dexagonal/panels-dom'
import studio from '../../../fixtures/studio.json'
import { load, save } from './storage.js'
import { panelIds } from './icons.js'

const views = { split: true, clone: true }
export const base: Catalog = {
  library: { ...views, minWidth: 196 },
  scope: { ...views, minWidth: 240, minHeight: 184 },
  controls: { ...views, minWidth: 208 },
  spectrum: { ...views, minHeight: 152 },
  notes: views,
}
export const templates = {
  studio: studio as Layout,
  grid: workspace(
    split(
      'y',
      0.5,
      split('x', 0.5, stack('library'), stack('scope'), 'columns'),
      split('x', 0.5, stack('controls'), stack('spectrum', 'notes'), 'columns'),
    ),
    'scope',
  ),
  stack: workspace(stack('scope', 'library', 'spectrum', 'controls', 'notes')),
  collapsed: workspace({
    ...split(
      'x',
      0.72,
      { ...split('y', 0.62, stack('scope'), stack('spectrum', 'notes')), collapsed: 'second' },
      stack('controls', 'library'),
    ),
    collapsed: 'second',
  }),
}
export type Template = keyof typeof templates
export const names = Object.keys(templates) as Template[]
function signature(n: Node | null): string {
  return !n
    ? ''
    : n.kind === 'stack'
      ? n.tabs.join(',')
      : '(' + signature(n.first) + n.axis + (n.collapsed ?? '') + signature(n.second) + ')'
}
export function identify(layout: Layout) {
  return names.find(
    (key) => signature(templates[key].windows[0]!.root) === signature(layout.windows[0]!.root),
  )
}
function rules() {
  const value = load('rules', base)
  try {
    validate(templates.studio, value)
    return value
  } catch {
    return base
  }
}
export function bindings() {
  try {
    return keymap(load<Keymap | undefined>('keys', undefined))
  } catch {
    return keymap()
  }
}
export function order(layout: Layout) {
  const value = load<string[]>('order', [])
  return Array.isArray(value)
    ? value.filter((t) => panelIds.some((id) => id === t) || Object.hasOwn(layout.copies ?? {}, t))
    : []
}
export function createStore() {
  const policies = rules()
  let initial = templates.studio
  try {
    initial = parseLayout(JSON.stringify(load('layout', initial)), base)
  } catch {
    /* Keep the last serialized snapshot until the next successful edit. */
  }
  // User switches limit future actions. Previously opened views belong to the saved workspace.
  const store = new PanelStore(initial, base)
  if (policies !== base) store.configure(policies)
  store.subscribe((e) => {
    if (e.reason === 'policy') save('rules', store.catalog)
    else save('layout', e.layout)
  })
  return store
}

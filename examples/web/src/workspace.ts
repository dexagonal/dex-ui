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

export const base: Catalog = {
  library: { minWidth: 196 },
  scope: { minWidth: 240, minHeight: 184 },
  controls: { minWidth: 208 },
  spectrum: { minHeight: 152 },
  notes: {},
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
}
export type Template = keyof typeof templates
export const names = Object.keys(templates) as Template[]
function signature(n: Node | null): string {
  return !n
    ? ''
    : n.kind === 'stack'
      ? n.tabs.join(',')
      : '(' + signature(n.first) + n.axis + signature(n.second) + ')'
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
export function order() {
  const value = load<string[]>('order', [])
  return Array.isArray(value) ? value.filter((t) => panelIds.some((id) => id === t)) : []
}
export function createStore() {
  const policies = rules()
  let initial = templates.studio
  try {
    initial = parseLayout(JSON.stringify(load('layout', initial)), policies)
  } catch {
    /* Keep the last serialized snapshot until the next successful edit. */
  }
  const store = new PanelStore(initial, policies)
  store.subscribe((e) => {
    if (e.reason === 'policy') save('rules', store.catalog)
    else save('layout', e.layout)
  })
  return store
}

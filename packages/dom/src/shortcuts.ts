export const defaults = {
  previous: 'Alt+Shift+ArrowLeft',
  next: 'Alt+Shift+ArrowRight',
  previousPane: 'Alt+Shift+ArrowUp',
  nextPane: 'Alt+Shift+ArrowDown',
  move: 'Alt+Shift+KeyM',
  resize: 'Alt+Shift+KeyR',
  toggleGroup: 'Alt+Shift+KeyH',
  splitRight: 'Alt+Shift+KeyL',
  splitBelow: 'Alt+Shift+KeyD',
  clone: 'Alt+Shift+KeyC',
  closeCopy: 'Alt+Shift+KeyX',
  floating: 'Alt+Shift+KeyF',
  extract: 'Alt+Shift+KeyW',
  gather: 'Alt+Shift+KeyG',
  undo: 'Alt+Shift+KeyZ',
  redo: 'Alt+Shift+KeyY',
  menu: 'Alt+Shift+KeyP',
  keys: 'Alt+Shift+KeyK',
} as const
export type Action = keyof typeof defaults
export type Keymap = Record<Action, string>
export const actions = Object.keys(defaults) as Action[]

// Escape belongs to cancellation. A modifier on its own cannot trigger an action.
const reservedKey = /^(?:(?:Shift|Control|Alt|Meta)(?:Left|Right)?|AltGraph|Escape|Unidentified)$/

export function binding(event: KeyboardEvent) {
  const { code, ctrlKey, altKey, metaKey, shiftKey } = event
  if (!code || reservedKey.test(code) || (!ctrlKey && !altKey && !metaKey)) return ''
  return [ctrlKey && 'Control', altKey && 'Alt', shiftKey && 'Shift', metaKey && 'Meta', code]
    .filter(Boolean)
    .join('+')
}
export function ariaBinding(combo: string) {
  return combo.replace(/(Key|Digit)(?=[A-Z0-9]$)/, '')
}
const arrows: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' }
const appleKeys: Record<string, string> = { Control: '⌃', Alt: '⌥', Shift: '⇧', Meta: '⌘' }

export function display(combo: string, platform = globalThis.navigator?.platform ?? '') {
  const apple = /^(Mac|iPhone|iPad|iPod)/.test(platform)
  const names: Record<string, string> = apple
    ? appleKeys
    : /^Win/.test(platform)
      ? { Meta: 'Win' }
      : { Control: 'Ctrl' }
  return ariaBinding(combo)
    .split('+')
    .map((key) => names[key] ?? arrows[key] ?? key)
    .join(apple ? '' : ' + ')
}
export function validateBinding(map: Keymap, action: Action, value: string) {
  if (!value) return
  if (
    !/^(?:Control\+)?(?:Alt\+)?(?:Shift\+)?(?:Meta\+)?[A-Za-z0-9]+$/.test(value) ||
    !/(?:Control|Alt|Meta)\+/.test(value) ||
    reservedKey.test(value.slice(value.lastIndexOf('+') + 1))
  )
    return 'modifier'
  if (actions.some((a) => a !== action && map[a] === value)) return 'conflict'
}
export function keymap(input?: Partial<Keymap>): Keymap {
  const keys = { ...defaults, ...input }
  for (const a of actions) {
    if (typeof keys[a] !== 'string' || validateBinding(keys, a, keys[a])) throw new TypeError(a)
  }
  return Object.fromEntries(actions.map((action) => [action, keys[action]])) as Keymap
}

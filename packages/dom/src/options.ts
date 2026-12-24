import type { PanelStyle, Appearance } from './appearance.js'
import type { Failure, Zone } from '@dexagonal/panels'
import { display, type Action, type Keymap } from './shortcuts.js'

export interface PanelView {
  appearance?: PanelStyle
  title: string
  /** Return a fresh icon in the receiving document. */
  icon?: (document: Document) => Node
  /** Runs once per view. Return a cleanup function for when this view closes. */
  mount: (container: HTMLElement, viewId: string, copiedFrom?: string) => void | (() => void)
}
export type Theme = 'light' | 'dark' | 'auto'
export type Mode = 'auto' | 'single' | 'compare' | 'focus'
export type Issue = Failure | 'blocked' | 'conflict' | 'modifier' | 'unavailable'
export interface PanelOptions {
  appearance?: Appearance
  panels: Record<string, PanelView>
  title?: string
  theme?: Theme
  tokens?: Record<`--dx-${string}`, string>
  labels?: Partial<Labels>
  keymap?: Partial<Keymap>
  onKeymap?: (keys: Keymap) => void
  onIssue?: (code: Issue) => void
  onConfigure?: (id: string) => void
  onWindow?: (document: Document, windowId: string) => void
  onMode?: (mode: Mode, windowId: string) => void
  onOrder?: (order: string[], windowId: string) => void
  onVisibility?: (id: string, visible: boolean, windowId: string) => void
  onViewsChange?: (views: ReadonlyMap<string, HTMLElement>) => void
  order?: string[]
  allowWindows?: boolean
  /** Allow dragging a panel outside all desktop windows to open a new one. Defaults to true. */
  allowTearOff?: boolean | ((id: string) => boolean)
  gap?: number
  compactWidth?: number
}

export const english = {
  previous: 'Previous panel',
  next: 'Next panel',
  previousPane: 'Previous pane',
  nextPane: 'Next pane',
  move: 'Move panel',
  resize: 'Resize panels',
  toggleGroup: 'Collapse or expand group',
  collapse: 'Collapse group',
  expand: 'Expand group',
  pin: 'Pin open',
  toggleGuide: 'Double-click to toggle the group. Shift-double-click to equalize.',
  splitRight: 'Split right',
  splitBelow: 'Split below',
  clone: 'Clone as tab',
  closeCopy: 'Close copy',
  floating: 'Float or dock',
  extract: 'Open in new window',
  tearOff: 'Release to open a new window',
  gather: 'Gather windows',
  undo: 'Undo layout',
  redo: 'Redo layout',
  menu: 'Panel menu',
  keys: 'Keyboard shortcuts',
  maximize: 'Focus panel',
  restore: 'Exit focus',
  dock: 'Dock panel',
  float: 'Float panel',
  main: 'Main window',
  window: 'Window',
  left: 'Split left',
  right: 'Split right',
  top: 'Split above',
  bottom: 'Split below',
  stack: 'Stack as tab',
  before: 'Insert before',
  after: 'Insert after',
  transfer: 'Move to window',
  targetLabel: 'Destination',
  destination: 'Place panel',
  whole: 'Entire window',
  empty: 'Drop a panel here or gather the open windows.',
  sheet: 'Open a second panel',
  compare: 'Compare panels',
  single: 'One panel',
  auto: 'Full layout',
  dismiss: 'Close',
  cancel: 'Cancel',
  confirm: 'Move',
  equal: 'Equalize',
  drag: 'Move',
  size: 'Resize',
  configure: 'Panel permissions',
  saved: 'Layout updated',
  insert: 'Drop here',
  reorder: 'Reorder',
  resizeGuide: 'Use the arrow keys to resize. Press Enter to equalize.',
  resizeFloatGuide: 'Use the arrow keys to resize the floating panel.',
  moveGuide: 'Tab selects a destination. Arrows split, Space stacks, Enter moves and Esc cancels.',
  record: 'Press a shortcut',
  reset: 'Restore defaults',
  unbound: 'Unassigned',
  clear: 'Clear binding',
  bindingHint: 'Choose a shortcut, then press the new keys. Backspace clears a binding. Esc cancels.',
  blocked: 'The browser blocked the new window. Allow pop-ups or float the panel here.',
  duplicate: 'That panel or window already exists.',
  invalid: 'Invalid layout.',
  missing: 'The layout is missing a panel.',
  target: 'Choose a different destination.',
  version: 'Unsupported layout version.',
  unknownPanel: 'This panel is unavailable.',
  unknownWindow: 'This window closed.',
  locked: 'This panel is fixed in place.',
  resizeDisabled: 'A panel in this group has resizing disabled.',
  dragDisabled: 'Dragging is disabled for this panel.',
  transferDisabled: 'This panel stays in its current window.',
  floatDisabled: 'This panel cannot float.',
  splitDisabled: 'Splitting is disabled for this panel.',
  cloneDisabled: 'Cloning is disabled for this panel.',
  stale: 'The layout changed. Start the move again.',
  unavailable: 'This action is unavailable here.',
  conflict: 'Another action uses these keys.',
  modifier: `Include ${display('Alt')}, ${display('Control')} or ${display('Meta')} with a key.`,
} satisfies Record<Action | Zone | Issue, string> & Record<string, string>
export type Labels = Record<keyof typeof english, string>

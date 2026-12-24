import { apply } from './command.js'
import { check, sourceId, type Catalog, type Command, type Layout, type Axis } from './model.js'
import { validate, checkAddedCopies } from './validate.js'

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const entry of Object.values(value)) freeze(entry)
  }
  return value
}
export interface Change {
  layout: Layout
  revision: number
  reason: Command['type'] | 'undo' | 'redo' | 'policy'
  /** Immediate view that was split or cloned. Omitted on restore and history traversal. */
  copiedFrom?: string
}
export type Listener = (event: Change) => void

/** The UI uses a single writer. Pass the drag-start revision to reject a stale placement. */
export class PanelStore {
  private undoStack: Layout[] = []
  private redoStack: Layout[] = []
  private listeners = new Set<Listener>()
  private state: Layout
  private rules: Catalog
  private serial = 0

  constructor(
    initial: Layout,
    policies: Catalog,
    private readonly capacity = 32,
  ) {
    validate(initial, policies)
    checkAddedCopies(initial, policies)
    this.state = freeze(structuredClone(initial))
    this.rules = freeze(structuredClone(policies))
  }
  get layout() {
    return this.state
  }
  get catalog() {
    return this.rules
  }
  source(id: string) {
    return sourceId(this.state, id)
  }
  policy(id: string) {
    return this.rules[this.source(id)]
  }
  split(id: string, axis: Axis) {
    this.dispatch({ type: 'split', id, axis })
    return this.state.focus
  }
  clone(id: string) {
    this.dispatch({ type: 'clone', id })
    return this.state.focus
  }
  closeCopy(id: string) {
    this.dispatch({ type: 'closeCopy', id })
  }
  collapse(id: string) {
    this.dispatch({ type: 'collapse', id })
  }
  expand(id: string, select = false) {
    this.dispatch({ type: 'expand', id, select })
  }
  get revision() {
    return this.serial
  }
  get canUndo() {
    return this.undoStack.length > 0
  }
  get canRedo() {
    return this.redoStack.length > 0
  }
  subscribe(fn: Listener) {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  preview(cmd: Command, expected = this.revision) {
    check(expected === this.serial, 'stale')
    return apply(this.state, cmd, this.rules)
  }
  dispatch(cmd: Command, expected = this.revision) {
    const next = this.preview(cmd, expected)
    if (cmd.type === 'recover') {
      this.undoStack = []
      this.redoStack = []
    } else if (cmd.type !== 'focus') {
      this.undoStack.push(this.state)
      if (this.undoStack.length > this.capacity) this.undoStack.shift()
      this.redoStack = []
    }
    this.notify(next, cmd.type, cmd.type === 'split' || cmd.type === 'clone' ? cmd.id : undefined)
  }
  configure(policy: Catalog) {
    validate(this.state, policy)
    this.rules = freeze(structuredClone(policy))
    this.undoStack = []
    this.redoStack = []
    this.notify(this.state, 'policy')
  }
  peek(direction: 'undo' | 'redo') {
    return (direction === 'undo' ? this.undoStack : this.redoStack).at(-1)
  }
  history(direction: 'undo' | 'redo') {
    const [from, to] =
      direction === 'undo' ? [this.undoStack, this.redoStack] : [this.redoStack, this.undoStack]
    const next = from.pop()
    if (!next) return
    to.push(this.state)
    this.notify(next, direction)
  }
  private notify(layout: Layout, reason: Change['reason'], copiedFrom?: string) {
    this.state = freeze(layout)
    const change = { layout, revision: ++this.serial, reason, ...(copiedFrom && { copiedFrom }) }
    for (const fn of this.listeners) fn(change)
  }
}

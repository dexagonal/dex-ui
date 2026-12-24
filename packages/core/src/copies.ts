import {
  check,
  groups,
  owner,
  sourceId,
  type Catalog,
  type Command,
  type Layout,
  type Node,
  type Policy,
} from './model.js'
import { focus, insert, remove } from './edit.js'

export function viewPolicies(layout: Layout, registered: Catalog): Catalog {
  if (!layout.copies) return registered
  const rules: Record<string, Policy> = Object.assign(Object.create(null), registered)
  for (const [id, copy] of Object.entries(layout.copies)) rules[id] = registered[copy.source]!
  return rules
}

export function addCopy(
  layout: Layout,
  command: Extract<Command, { type: 'split' | 'clone' }>,
  rules: Catalog,
) {
  const { id, type } = command
  const w = owner(layout, id)
  check(rules[id]?.[type] === true, type === 'clone' ? 'cloneDisabled' : 'splitDisabled')
  if (type === 'split') check(command.axis === 'x' || command.axis === 'y')
  const source = sourceId(layout, id)
  const prefix = source.slice(0, 92) + '.'
  let suffix = 2
  while (Object.hasOwn(rules, prefix + suffix)) suffix++
  const fresh = prefix + suffix
  insert(w, fresh, id, type === 'clone' ? 'after' : command.axis === 'x' ? 'right' : 'bottom')
  ;(layout.copies ??= {})[fresh] = { source, kind: type }
  layout.focus = fresh
}

export function closeCopy(layout: Layout, id: string) {
  const copies = layout.copies
  check(copies && Object.hasOwn(copies, id), 'target')
  const { source } = copies[id]!
  delete copies[id]
  if (!Object.keys(copies).length) delete layout.copies
  const w = owner(layout, id)
  const docked = groups(w.root).some((g) => g.active === id)
  const neighbor = layout.focus === id ? afterClose(w.root, id) : undefined
  remove(w, id)
  if (layout.focus !== id) return
  const floating = w.floats.at(-1)?.id
  focus(layout, (docked ? (neighbor ?? floating) : (floating ?? neighbor)) ?? source)
}

// Stay in the same stack, then try the sibling before leaving this split.
function afterClose(node: Node | null, id: string): string | undefined {
  if (!node) return
  if (node.kind === 'stack') {
    if (node.active !== id) return node.active
    const index = node.tabs.indexOf(id)
    return node.tabs[index - 1] ?? node.tabs[index + 1]
  }
  const { first, second } = node
  return groups(second).some((g) => g.active === id)
    ? (afterClose(second, id) ?? afterClose(first, id))
    : (afterClose(first, id) ?? afterClose(second, id))
}

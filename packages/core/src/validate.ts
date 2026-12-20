import { check, type Catalog, type Layout, type Rect, type Node } from './model.js'

const validID = (s: unknown): s is string => typeof s === 'string' && /^[a-zA-Z0-9._:-]{1,96}$/.test(s)
const record = (o: unknown) => typeof o === 'object' && o !== null && !Array.isArray(o)
const only = (o: object, keys: string[]) => Object.keys(o).every((k) => keys.includes(k))
export function normalized(r: Rect) {
  return (
    record(r) &&
    only(r, ['x', 'y', 'w', 'h']) &&
    [r.x, r.y, r.w, r.h].every(Number.isFinite) &&
    r.x >= 0 &&
    r.y >= 0 &&
    r.w > 0 &&
    r.h > 0 &&
    r.x + r.w <= 1.0000001 &&
    r.y + r.h <= 1.0000001
  )
}

export function validate(data: unknown, c: Catalog): asserts data is Layout {
  const s = data as Layout
  check(record(s) && only(s, ['version', 'focus', 'windows']))
  check(s.version === 1, 'version')
  const count = Object.keys(c).length
  check(count > 0 && count <= 512 && Array.isArray(s.windows) && s.windows[0]?.id === 'main')
  const seen = new Set<string>(),
    windows = new Set<string>(),
    active = new Set<string>()
  const add = (id: string) => {
    check(validID(id))
    const p = c[id]
    check(Object.hasOwn(c, id) && p, 'unknownPanel')
    check(record(p))
    check(
      [p.minWidth ?? 168, p.minHeight ?? 120].every((v) => Number.isFinite(v) && v >= 1 && v <= 100000),
    )
    for (const key of ['move', 'drag', 'resize', 'transfer', 'float'] as const)
      check(p[key] === undefined || typeof p[key] === 'boolean')
    check(!seen.has(id), 'duplicate')
    seen.add(id)
  }
  for (const w of s.windows) {
    check(
      record(w) &&
        only(w, ['id', 'root', 'floats']) &&
        validID(w.id) &&
        Array.isArray(w.floats) &&
        (w.id === 'main' || w.root || w.floats.length),
    )
    check(!windows.has(w.id), 'duplicate')
    windows.add(w.id)
    const links = new Map<string, string>()
    const visit = (n: Node, depth: number) => {
      check(record(n) && depth <= 32)
      if (n.kind === 'stack') {
        check(only(n, ['kind', 'active', 'tabs']) && Array.isArray(n.tabs) && n.tabs.includes(n.active))
        active.add(n.active)
        n.tabs.forEach(add)
      } else {
        check(
          only(n, ['kind', 'axis', 'ratio', 'first', 'second', 'link']) &&
            n.kind === 'split' &&
            (n.axis === 'x' || n.axis === 'y') &&
            Number.isFinite(n.ratio) &&
            n.ratio > 0 &&
            n.ratio < 1,
        )
        if (n.link !== undefined) {
          const value = n.axis + n.ratio
          check(validID(n.link) && (!links.has(n.link) || links.get(n.link) === value))
          links.set(n.link, value)
        }
        visit(n.first, depth + 1)
        visit(n.second, depth + 1)
      }
    }
    if (w.root !== null) visit(w.root, 0)
    for (const f of w.floats) {
      check(record(f) && only(f, ['id', 'frame']) && normalized(f.frame))
      add(f.id)
      active.add(f.id)
    }
  }
  check(seen.size === count, 'missing')
  check(seen.has(s.focus), 'unknownPanel')
  check(active.has(s.focus))
}

export function parseLayout(source: string, c: Catalog): Layout {
  check(source.length <= 1048576)
  let data: unknown
  try {
    data = JSON.parse(source)
  } catch {
    check(false)
  }
  validate(data, c)
  return data
}

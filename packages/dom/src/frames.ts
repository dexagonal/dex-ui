import type { Projection, Rect } from '@dexagonal/panels'
import type { Surface } from './surface.js'
import { backgroundMasks, styleFields, resolveAppearance, type PanelStyle } from './appearance.js'
import { addGroup, addDivider } from './chrome.js'
import { rect } from './elements.js'
import { paintMaterial, placeBody, type Contours } from './material.js'

type Frame = ReturnType<typeof addGroup> & { bounds?: Rect; z?: number }

function sameFields(a?: object, b?: object): boolean {
  if (a === b) return true
  if (!a || !b || Object.keys(a).length !== Object.keys(b).length) return false
  return Object.entries(a).every(([key, value]) => {
    const next = Reflect.get(b, key)
    return Object.hasOwn(b, key) && (key === 'separator' ? sameFields(value, next) : next === value)
  })
}

function sameFrame(a: PanelStyle, b: PanelStyle) {
  if (a.shape?.points || a.shape?.corners) return false
  return styleFields.every((key) => key === 'material' || sameFields(a[key], b[key]))
}

/** The live controls associated with the current projection, reused during a gesture. */
export class Frames {
  #frames = new Map<string, Frame>()
  #dividers: HTMLElement[] = []

  mask(root: HTMLElement) {
    backgroundMasks.get(root)?.(this.#frames.values())
  }
  clear() {
    this.#frames.clear()
    this.#dividers = []
  }
  build(s: Surface, p: Projection) {
    this.#frames.clear()
    for (const [i, g] of p.groups.entries()) this.#frames.set(g.active, addGroup(s, g, i))
    this.#dividers = p.dividers.map((d) => addDivider(s, d))
  }
  highlight(id: string) {
    for (const [key, frame] of this.#frames) {
      const active = String(key === id)
      if (frame.group.dataset.active !== active) frame.group.dataset.active = active
    }
  }

  // Material sliders change paint only. Check all styles before writing, and
  // rebuild normally for stacked tabs, custom parts and geometry changes.
  updateMaterials(s: Surface) {
    if (s.projection.compact || !this.#frames.size) return false
    const changes = []
    for (const g of s.projection.groups) {
      if (g.tabs.length !== 1) return false
      const f = this.#frames.get(g.active)!
      const next = resolveAppearance(
        s.host.appearance,
        g,
        s.host.store.source(g.active),
        s.host.view(g.active).appearance,
      )
      if (!f.style.material || !next.material || !sameFrame(f.style, next)) return false
      changes.push({ f, material: next.material })
    }
    for (const { f, material } of changes) {
      if (!sameFields(f.style.material, material)) paintMaterial(f.group, material)
      f.style.material = material
    }
    return true
  }
  position(p: Projection) {
    const changed: Frame[] = []
    // Floating previews can reorder the groups before the gesture commits.
    p.groups.forEach(({ active, rect: r, floating }, i) => {
      const frame = this.#frames.get(active)!
      const z = floating ? 100 + 3 * i : 0
      const old = frame.bounds
      if (old && old.x === r.x && old.y === r.y && old.w === r.w && old.h === r.h && frame.z === z)
        return
      if (frame.z !== z) {
        frame.z = z
        frame.group.style.zIndex = String(z)
        frame.body.style.zIndex = String(z + 1)
        if (frame.corner) frame.corner.style.zIndex = String(z + 2)
      }
      frame.bounds = r
      rect(frame.group, r)
      changed.push(frame)
    })
    p.dividers.forEach((d, i) => rect(this.#dividers[i]!, d.rect))

    // Finish frame writes before measuring any header. Reads interleaved with
    // body placement otherwise force a synchronous layout for every group.
    for (const f of changed) {
      f.bar = Math.min(f.header.offsetHeight, f.bounds!.h)
      if (f.corner && f.group.dataset.header === 'bottom') f.inset = f.bar + f.group.clientTop
    }
    const paths: Contours = new Map()
    for (const f of changed) {
      const r = f.bounds!
      placeBody(f.group, f.body, r, f.style, f.bar, paths)
      if (f.corner)
        rect(f.corner, { x: r.x + r.w - 24, y: r.y + Math.max(0, r.h - 24 - f.inset), w: 24, h: 24 })
    }
  }
}

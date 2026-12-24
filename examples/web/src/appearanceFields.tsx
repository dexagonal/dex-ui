import type {
  Appearance,
  CollapseStyle,
  HeaderSeparator,
  PanelStyle,
  Shape,
} from '@dexagonal/panels-dom'
import { text } from './strings.js'

const labels = text.edit

export function choice<T extends string>(
  label: string,
  choices: Record<T, string>,
  value: string,
  select: (next: T) => void,
) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => select(event.target.value as T)}>
        {Object.entries<string>(choices).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}

function range(
  label: string,
  value: number,
  min: number,
  max: number,
  change: (n: number) => void,
  unit = 'px',
) {
  return (
    <label className="lab-adjust">
      {label}
      <span aria-hidden="true">
        {value}
        {unit}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        aria-label={label}
        aria-valuetext={value + unit}
        onChange={(event) => change(event.target.valueAsNumber)}
      />
    </label>
  )
}

type Edit = { style: PanelStyle; change: (patch: PanelStyle) => void }

export function MaterialFields({ style, change }: Edit) {
  const m = style.material ?? {}
  const frosted = m.type === 'glass' || m.type === 'acrylic'
  const acrylic = m.type === 'acrylic'
  const opacity = m.opacity ?? (acrylic ? 0.78 : frosted ? 0.6 : 0.72)
  return (
    <>
      {choice(labels.material, labels.materials, m.type ?? 'solid', (type) =>
        change({ material: { ...m, type } }),
      )}
      {m.type &&
        m.type !== 'solid' &&
        range(
          labels.opacity,
          Math.round(opacity * 100),
          0,
          100,
          (n) => change({ material: { ...m, opacity: n / 100 } }),
          '%',
        )}
      {frosted && (
        <>
          {range(labels.blur, m.blur ?? (acrylic ? 28 : 14), 0, 64, (blur) =>
            change({ material: { ...m, blur } }),
          )}
          {range(
            labels.saturation,
            Math.round((m.saturation ?? 1.3) * 100),
            0,
            400,
            (n) => change({ material: { ...m, saturation: n / 100 } }),
            '%',
          )}
        </>
      )}
      {range(
        labels.sheen,
        Math.round((m.highlight ?? (frosted ? 0.16 : 0)) * 100),
        0,
        100,
        (n) => change({ material: { ...m, highlight: n / 100 } }),
        '%',
      )}
    </>
  )
}

const cut: Shape = {
  type: 'polygon',
  points: [
    [0, 0],
    [0.97, 0],
    [0.97, 0.016],
    [1, 0.016],
    [1, 1],
    [0.03, 1],
    [0.03, 0.984],
    [0, 0.984],
  ],
}
export function FrameFields({ style, change }: Edit) {
  const s = style.shape ?? {}
  const b = style.border ?? {}
  const size = s.corners ? Math.max(...s.corners) : (s.size ?? 12)
  return (
    <>
      {choice(labels.shape, labels.shapes, s.type ?? 'round', (type) =>
        change({ shape: type === 'polygon' ? cut : { type, size } }),
      )}
      {s.type !== 'square' &&
        s.type !== 'polygon' &&
        range(labels.corners, size, 0, s.type === 'chamfer' ? 28 : 42, (next) =>
          change({ shape: { type: s.type ?? 'round', size: next } }),
        )}
      {range(labels.edge, b.width ?? 1, 0, 8, (width) => change({ border: { ...b, width } }))}
      {range(labels.glow, b.glow ?? 0, 0, 48, (glow) =>
        change({
          border: { ...b, glow },
          effects: { ...style.effects, focusGlow: glow, hoverGlow: glow },
        }),
      )}
      {range(labels.inner, b.innerGlow ?? 0, 0, 48, (innerGlow) =>
        change({ border: { ...b, innerGlow } }),
      )}
    </>
  )
}

interface StripProps {
  value: Appearance
  change: (style: Appearance) => void
  panel?: string
}

export function StripFields({ value, change, panel }: StripProps) {
  const l = text.strips
  const target = panel ? value.panels?.[panel] : value.workspace
  const current = { ...value.defaults?.collapse, ...value.workspace?.collapse, ...target?.collapse }
  const set = (next?: CollapseStyle) => {
    const style = { ...target, collapse: next && { ...target?.collapse, ...next } }
    change(
      panel ? { ...value, panels: { ...value.panels, [panel]: style } } : { ...value, workspace: style },
    )
  }
  return (
    <div className="lab-strips" role="group" aria-label={l.group}>
      {panel && <strong>{l.group}</strong>}
      {choice(l.tabs, l.modes, current.tabs ?? 'both', (tabs) => set({ tabs }))}
      {choice(l.click, l.actions, current.click ?? 'expand', (click) => set({ click }))}
      {choice(l.hover, l.actions, current.hover ?? 'none', (hover) => set({ hover }))}
      {panel &&
        current.hover &&
        current.hover !== 'none' &&
        range(l.delay, current.hoverDelay ?? 300, 0, 5000, (hoverDelay) => set({ hoverDelay }), 'ms')}
      {panel && target?.collapse && (
        <button type="button" onClick={() => set()}>
          {l.inherit}
        </button>
      )}
    </div>
  )
}

function SeparatorFields({ style, change }: Edit) {
  const header = style.header
  const line = header?.separator
  const visible = line?.visible !== false
  const update = (patch: HeaderSeparator) =>
    change({ header: { ...header, separator: { ...line, ...patch } } })
  const accent = 'var(--dx-accent)'
  const color = !line?.color ? 'theme' : line.color === accent ? 'accent' : 'custom'
  return (
    <>
      <label>
        {labels.separator}
        <input
          type="checkbox"
          role="switch"
          checked={visible}
          onChange={(e) => update({ visible: e.target.checked })}
        />
      </label>
      {visible && (
        <>
          {range(labels.thickness, line?.thickness ?? 1, 1, 16, (thickness) => update({ thickness }))}
          {choice(labels.separatorColor, labels.separatorColors, color, (key) =>
            update({ color: key === 'theme' ? undefined : key === 'accent' ? accent : '#9995ff' }),
          )}
          {color === 'custom' && (
            <label>
              {labels.customColor}
              <input
                type="color"
                value={line?.color}
                onChange={(e) => update({ color: e.target.value })}
              />
            </label>
          )}
        </>
      )}
    </>
  )
}

export function HeaderFields({ style, change }: Edit) {
  const h = style.header ?? {}
  const d = style.dragHandle ?? {}
  const showGrip = !d.source || d.source === 'handle' || d.source === 'all'
  return (
    <>
      {choice(labels.position, labels.positions, h.position ?? 'auto', (position) => {
        const header = { ...h }
        if (position === 'auto') delete header.position
        else header.position = position
        change({ header })
      })}
      {h.position !== 'hidden' && (
        <>
          {choice(labels.tabs, labels.tabStyles, style.tabs?.style ?? 'underline', (tab) =>
            change({ tabs: { ...style.tabs, style: tab } }),
          )}
          <SeparatorFields style={style} change={change} />
          {range(labels.height, h.height ?? 44, 32, 76, (height) =>
            change({ header: { ...h, height } }),
          )}
          {range(labels.font, h.size ?? 13, 10, 20, (size) => change({ header: { ...h, size } }))}
          {choice(labels.drag, labels.sources, d.source ?? 'all', (source) =>
            change({ dragHandle: { ...d, source, visible: source === 'handle' ? true : d.visible } }),
          )}
          {showGrip &&
            choice(
              labels.grip,
              labels.grips,
              d.visible === false ? 'hidden' : (d.position ?? 'left'),
              (side) =>
                change({
                  dragHandle: {
                    position: side === 'hidden' ? 'left' : side,
                    visible: side !== 'hidden',
                    source: side === 'hidden' && d.source === 'handle' ? 'all' : d.source,
                  },
                }),
            )}
        </>
      )}
    </>
  )
}

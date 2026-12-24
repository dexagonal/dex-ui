import { text } from './strings.js'

const icons = {
  library: 'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z',
  scope: 'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
  spectrum: 'M3 12h4v8H3zm7-8h4v16h-4zm7 4h4v12h-4z',
  controls:
    'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h3m4 0h11M7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m-7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  notes: 'M13 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8m-11 0 9-9 4 4-9 9-5 1z',
  studio: 'M3 4h18v16H3zm5 0v16m8 0V4m-8 9h8',
  grid: 'M3 4h18v16H3zm9 0v16M3 12h18',
  stack: 'M3 4h18v16H3zM3 9h18m-12-5v5m6-5v5',
  collapsed: 'M3 4h18v16H3zM17 4v16M3 16h14M8 8l3 2-3 2',
  undo: 'M9 5 3 11l6 6M3 11h10a8 8 0 0 1 8 8',
  redo: 'm15 5 6 6-6 6m6-6H11a8 8 0 0 0-8 8',
  reset: 'M4 10a8.3 8.3 0 1 1 1 7M4 4v6h6',
  keyboard:
    'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M6 9h.2M10 9h.2M14 9h.2M18 9h.2M6 12h.2M10 12h.2M14 12h.2M18 12h.2M8 15h8',
  brush: 'm9 12 9-9a2 2 0 0 1 3 3l-9 9m-3-3c-5 0-3 6-7 7 6 3 10 0 10-4z',
  palette:
    'M12 3a9 9 0 1 0 0 18c2 0 2-1.6 1-3a2 2 0 0 1 2-3h2c5 0 5-6 2-9-2-2-4-3-7-3ZM7 12h.2M9 8h.2M13 7h.2M17 10h.2',
  moon: 'M20 14A9 9 0 0 1 10 4a8.5 8.5 0 1 0 10 10Z',
  sun: 'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  check: 'm5 12 5 5L19 7',
  close: 'M6 6l12 12M6 18 18 6',
  plus: 'M5 12h14M12 5v14',
  play: 'M7 4 20 12 7 20Z',
  stop: 'M6 6h12v12H6z',
  gather: 'M4 8h12v12H4zm4-4h12v12m-5-7 3-3M4 4v2m0-2h2',
  security: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  move: 'M12 2v20M2 12h20M9 5l3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3',
  windows: 'M3 4h18v16H3zM3 9h18M8 9v11',
  more: 'M5 12h.1M12 12h.1M19 12h.1',
} as const
export type IconName = keyof typeof icons
export const panelIds = ['library', 'scope', 'spectrum', 'controls', 'notes'] as const
export type PanelID = (typeof panelIds)[number]

export function Icon({ name, size = 17 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === 'play' || name === 'stop' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3.5 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  )
}
function makeIcon(doc: Document, id: PanelID) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.classList.add('dx-icon')
  const path = doc.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', icons[id])
  svg.append(path)
  return svg
}
export const views = Object.fromEntries(
  panelIds.map((id) => [id, { title: text[id], icon: (doc: Document) => makeIcon(doc, id) }]),
)

export function Brand() {
  return (
    <div className="brand">
      <svg aria-hidden="true" viewBox="0 0 30 30" width="28" height="28" fill="currentColor">
        <rect x="1" y="1" width="11" height="28" rx="3" />
        <rect x="14.5" y="1" width="14.5" height="16" rx="3" />
        <rect x="14.5" y="19.5" width="14.5" height="9.5" rx="3" />
      </svg>
      <span>{text.title}</span>
      <b>{text.lab}</b>
    </div>
  )
}

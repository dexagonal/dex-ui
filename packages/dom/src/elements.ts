import type { Rect } from '@dexagonal/panels'

export function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  cls: string,
  text?: string,
) {
  const next = doc.createElement(tag)
  next.className = cls
  if (text) next.textContent = text
  return next
}
export function button(doc: Document, title: string, cls: string, fn: (event: MouseEvent) => void) {
  const b = el(doc, 'button', cls)
  b.type = 'button'
  b.title = title
  b.setAttribute('aria-label', title)
  b.addEventListener('click', fn)
  return b
}
export function rect(element: HTMLElement, r: Rect) {
  const s = element.style
  s.left = r.x + 'px'
  s.top = r.y + 'px'
  s.width = r.w + 'px'
  s.height = r.h + 'px'
}
export function uuid() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (x) => x.toString(36)).join('-')
}
export const paths = {
  menu: 'M5 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2m7 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2m7 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2',
  extract: 'M13 4h7v7m0-7L10 14m0-9H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
  maximize: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  restore: 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
  dismiss: 'M6 6l12 12M6 18 18 6',
  grip: 'M9 5v.1M15 5v.1M9 12v.1m6-.1v.1M9 19v.1m6-.1v.1',
  sheet: 'M4 4h16v16H4zm0 10h16',
  expand: 'M9 7l-5 5 5 5m6-10 5 5-5 5',
  pin: 'M14 3l7 7-2 2-2-1-5 5-1 4-7-7 4-1 5-5-1-2zM3 21l5-5',
}
export function icon(doc: Document, name: keyof typeof paths) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.classList.add('dx-icon')
  const path = doc.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[name])
  if (name === 'grip') path.setAttribute('stroke-width', '3.2')
  svg.append(path)
  return svg
}
export function symbol(doc: Document, name: keyof typeof paths, label: string, fn: () => void) {
  const b = button(doc, label, 'dx-button', fn)
  b.dataset.action = name
  b.append(icon(doc, name))
  return b
}
export function cleanup<T extends EventTarget>(
  target: T,
  type: string,
  fn: (e: Event) => void,
  capture = false,
) {
  target.addEventListener(type, fn, capture)
  return () => target.removeEventListener(type, fn, capture)
}

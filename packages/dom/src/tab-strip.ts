/** Scroll just the tab list. The workspace may sit inside a scrolling document. */
function reveal(tab: HTMLElement, strip: HTMLElement) {
  if (!tab.isConnected || !strip.clientWidth || strip.scrollWidth <= strip.clientWidth) return
  const bounds = strip.getBoundingClientRect()
  // Client rectangles include CSS transforms. scrollBy takes layout pixels.
  const scale = bounds.width / strip.offsetWidth
  if (!scale) return
  const rect = tab.getBoundingClientRect()
  const start = (rect.left - bounds.left) / scale - strip.clientLeft
  const end = (rect.right - bounds.left) / scale - strip.clientLeft - strip.clientWidth
  // Rounding outwards at both ends makes a full-width tab oscillate by a pixel.
  const left = Math.round(start < 0 ? start : Math.max(0, end))
  if (left) strip.scrollBy({ left, behavior: 'instant' })
}

interface Position {
  left: number
  width: number
}

interface Strip {
  key: string
  element: HTMLElement
  tab: HTMLElement
  observer: ResizeObserver
  aligned?: Position
}

function align(strip: Strip) {
  const { element, tab } = strip
  reveal(tab, element)
  strip.aligned = { left: element.scrollLeft, width: element.clientWidth }
}

/** Each multi-tab list owns its scroll position, including the compact switcher. */
export class TabStrips {
  private readonly current = new Map<string, Strip>()
  private readonly previous = new Map<string, { left: number; selected: string; aligned: Position }>()

  reset(focusOnly = false) {
    if (!focusOnly) this.previous.clear()
    for (const { key, element, tab, observer, aligned } of this.current.values()) {
      observer.disconnect()
      // Several focus events can rebuild the strip before its first layout.
      if (focusOnly && aligned)
        this.previous.set(key, { left: element.scrollLeft, selected: tab.id, aligned })
    }
    this.current.clear()
  }

  observe(element: HTMLElement, focused: string) {
    if (element.childElementCount < 2) return
    const tab = element.querySelector<HTMLElement>(':scope > [aria-selected=true]')
    if (!tab) return
    const id = tab.dataset.tab!
    // Focus changes rebuild the controls without reordering tabs.
    const key = element.firstElementChild!.id
    const saved = this.previous.get(key)
    const observer = new element.ownerDocument.defaultView!.ResizeObserver(() => {
      if (!tab.isConnected) return
      if (!strip.aligned && saved) {
        element.scrollTo({ left: saved.left, behavior: 'instant' })
        if (id !== focused && saved.selected === tab.id) strip.aligned = saved.aligned
      }
      // Respect manual scrolling when a badge changes in the background.
      const { aligned } = strip
      if (aligned?.width === element.clientWidth && aligned.left !== element.scrollLeft) return
      align(strip)
    })
    const strip: Strip = { key, tab, element, observer }
    this.current.set(id, strip)
    observer.observe(element)
    // An earlier tab gaining an icon can move the selection without resizing it.
    for (const button of element.children) observer.observe(button, { box: 'border-box' })
  }

  focus(id: string) {
    const strip = this.current.get(id)
    // Initial placement waits for post-layout dimensions, including React portals.
    if (strip?.aligned) align(strip)
  }
}

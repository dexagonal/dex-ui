/** Scroll just the tab list. The workspace may sit inside a scrolling document. */
export function reveal(tab: HTMLElement, strip: HTMLElement) {
  const vertical = strip.ariaOrientation === 'vertical'
  const size = vertical ? strip.clientHeight : strip.clientWidth
  if (!tab.isConnected || !size || (vertical ? strip.scrollHeight : strip.scrollWidth) <= size) return
  const bounds = strip.getBoundingClientRect()
  // Client rectangles include CSS transforms. scrollBy takes layout pixels.
  const scale = vertical ? bounds.height / strip.offsetHeight : bounds.width / strip.offsetWidth
  if (!scale) return
  const rect = tab.getBoundingClientRect()
  const edge = vertical ? 'top' : 'left'
  const start = (rect[edge] - bounds[edge]) / scale - (vertical ? strip.clientTop : strip.clientLeft)
  const end = start + (vertical ? rect.height : rect.width) / scale - size
  // Rounding outwards at both ends makes a full-width tab oscillate by a pixel.
  const distance = Math.round(start < 0 ? start : Math.max(0, end))
  if (distance) strip.scrollBy({ [edge]: distance, behavior: 'instant' })
}

interface Position {
  offset: number
  size: number
}

function position(element: HTMLElement): Position {
  return element.ariaOrientation === 'vertical'
    ? { offset: element.scrollTop, size: element.clientHeight }
    : { offset: element.scrollLeft, size: element.clientWidth }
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
  strip.aligned = position(element)
}

/** Each multi-tab list owns its scroll position, including the compact switcher. */
export class TabStrips {
  readonly #current = new Map<string, Strip>()
  readonly #previous = new Map<string, { offset: number; selected: string; aligned: Position }>()

  reset(focusOnly = false) {
    if (!focusOnly) this.#previous.clear()
    for (const { key, element, tab, observer, aligned } of this.#current.values()) {
      observer.disconnect()
      // Several focus events can rebuild the strip before its first layout.
      if (focusOnly && aligned)
        this.#previous.set(key, { offset: position(element).offset, selected: tab.id, aligned })
    }
    this.#current.clear()
  }

  observe(element: HTMLElement, focused: string) {
    if (element.childElementCount < 2) return
    const tab = element.querySelector<HTMLElement>(':scope > [aria-selected=true]')
    if (!tab) return
    const id = tab.dataset.tab!
    // Focus changes rebuild the controls without reordering tabs.
    const key = element.firstElementChild!.id
    const saved = this.#previous.get(key)
    const observer = new element.ownerDocument.defaultView!.ResizeObserver(() => {
      if (!tab.isConnected) return
      if (!strip.aligned && saved) {
        element.scrollTo({
          [element.ariaOrientation === 'vertical' ? 'top' : 'left']: saved.offset,
          behavior: 'instant',
        })
        if (id !== focused && saved.selected === tab.id) strip.aligned = saved.aligned
      }
      // Respect manual scrolling when a badge changes in the background.
      const { aligned } = strip
      const current = position(element)
      if (aligned?.size === current.size && aligned.offset !== current.offset) return
      align(strip)
    })
    const strip: Strip = { key, tab, element, observer }
    this.#current.set(id, strip)
    observer.observe(element)
    // An earlier tab gaining an icon can move the selection without resizing it.
    for (const button of element.children) observer.observe(button, { box: 'border-box' })
  }

  focus(id: string) {
    const strip = this.#current.get(id)
    // Initial placement waits for post-layout dimensions, including React portals.
    if (strip?.aligned) align(strip)
  }
}

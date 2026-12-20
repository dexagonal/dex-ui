import { test } from 'node:test'
import assert from 'node:assert/strict'
import { desktopDrag, measureFrame, alignPopup } from '../packages/dom/dist/desktop.js'

function workspace() {
  const host = { windows: new Map() }
  function add(id, screenX, screenY) {
    const win = {
      screenX,
      screenY,
      outerWidth: 920,
      outerHeight: 740,
      innerWidth: 900,
      innerHeight: 650,
      closed: false,
    }
    const s = { id, win, host, doc: { hidden: false }, lastActive: host.windows.size }
    host.windows.set(id, s)
    return s
  }
  const main = add('main', 10, 20)
  const handle = {
    closest: () => ({ getBoundingClientRect: () => ({ left: 80, top: 50, width: 650, height: 480 }) }),
  }
  const point = (x, y) => ({ clientX: x - 20, clientY: y - 100, screenX: x, screenY: y })
  const down = point(320, 170)
  measureFrame(main.win, down)
  const drop = (x, y) => desktopDrag(main, handle, down)(point(x, y))
  return { add, main, drop }
}

test('outside coordinates retain the exact grab offset on a screen above and left of the primary', () => {
  const { main, drop } = workspace()
  assert.deepEqual(drop(-600, -510), {
    kind: 'window',
    placement: { source: main, left: -820, top: -530, width: 670, height: 500 },
  })
  assert.equal(drop(320, 99).kind, 'chrome')
  assert.equal(drop(320, 100).kind, 'surface')
  assert.equal(drop(925, 320).kind, 'chrome')
  assert.equal(drop(930, 320).kind, 'window')
})

test('hit testing reserves the entire frontmost frame and ignores hidden or closed destinations', () => {
  const { add, drop } = workspace()
  const back = add('back', -1000, 30)
  const front = add('front', -980, 70)
  assert.equal(drop(-600, 123).kind, 'chrome')
  assert.deepEqual(drop(-600, 180), { kind: 'surface', surface: front, x: 370, y: 30 })
  front.doc.hidden = true
  assert.deepEqual(drop(-600, 180), { kind: 'surface', surface: back, x: 390, y: 70 })
  back.win.closed = true
  assert.equal(drop(-600, 180).kind, 'window')
})

test('popup alignment waits for the OS frame and leaves a browser-sized tab alone', () => {
  const { add, drop } = workspace()
  const { placement } = drop(1420, 420)
  const child = add('child', 0, 0)
  const next = []
  const moves = []
  child.root = { isConnected: true, getBoundingClientRect: () => ({ left: 10, top: 10 }) }
  Object.assign(child.win, {
    outerWidth: 0,
    outerHeight: 0,
    innerWidth: 670,
    innerHeight: 500,
    requestAnimationFrame: (fn) => next.push(fn),
    moveTo: (x, y) => moves.push([x, y]),
  })
  alignPopup(child, placement)
  next.shift()()
  assert.deepEqual(moves, [])
  Object.assign(child.win, { outerWidth: 670, outerHeight: 567 })
  next.shift()()
  assert.deepEqual(moves, [[1190, 323]])
  Object.assign(child.win, { outerWidth: 1280, innerWidth: 1280 })
  alignPopup(child, placement)
  next.shift()()
  assert.equal(moves.length, 1)
})

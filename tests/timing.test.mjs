import test from 'node:test'
import assert from 'node:assert/strict'
import { FrameClock } from '../packages/dom/dist/timing.js'

test('shader time follows real seconds at low and fractional frame rates', () => {
  for (const hz of [60, 90, 120]) {
    for (const fps of [1, 5, 24, 30, 60]) {
      const clock = new FrameClock(fps)
      let samples = 0,
        elapsed = 0
      for (let i = 0; i <= 2 * hz; i++) {
        const delta = clock.advance((i * 1000) / hz)
        if (delta === undefined) continue
        samples++
        elapsed += delta
      }
      assert.equal(samples, 2 * fps + 1)
      assert.ok(Math.abs(elapsed - 2) < 0.0001)
    }
  }
})

test('resizing keeps animation time, returning to a hidden surface skips the pause', () => {
  const clock = new FrameClock(24)
  assert.equal(clock.advance(400), 0)
  assert.equal(clock.advance(410), undefined)
  assert.equal(clock.advance(420, true), 0.02)
  assert.equal(clock.advance(444), 0.024)
  clock.pause()
  assert.equal(clock.advance(5400), 0)
  assert.equal(clock.advance(5450), 0.05)
  assert.equal(clock.advance(7600), 0.1)
})

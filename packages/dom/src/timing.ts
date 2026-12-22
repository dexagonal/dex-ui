/** Keep the next sample aligned to the requested rate across uneven display frames. */
export class FrameClock {
  private last?: number
  private due = 0
  private readonly step: number

  constructor(fps: number) {
    this.step = 1000 / fps
  }

  pause() {
    this.last = undefined
    this.due = 0
  }

  wait(stamp: number) {
    return this.due - stamp
  }

  // Return elapsed animation seconds, or skip this refresh. Resizes must draw immediately.
  advance(stamp: number, resize = false) {
    if (!resize && stamp + 0.5 < this.due) return
    const elapsed = this.last === undefined ? 0 : stamp - this.last
    if (this.last === undefined || elapsed > 2 * this.step) this.due = stamp + this.step
    else if (stamp + 0.5 >= this.due)
      this.due += this.step * (1 + Math.floor((stamp + 0.5 - this.due) / this.step))
    this.last = stamp
    return Math.max(0, Math.min(elapsed, Math.max(100, 2 * this.step))) / 1000
  }
}

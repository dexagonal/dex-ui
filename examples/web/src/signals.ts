import { text } from './strings.js'

export const ranges = {
  frequency: [100, 700, 5],
  blend: [0, 100, 1],
  phase: [0, 360, 1],
  gain: [10, 100, 1],
} as const
export type Param = keyof typeof ranges
export const params = Object.keys(ranges) as Param[]
export type Signal = Record<Param, number> & { color: number; name: string }
export const presets: Signal[] = [
  [320, 72, 36, 86],
  [180, 27, 100, 72],
  [440, 92, 260, 82],
  [580, 50, 310, 80],
  [140, 87, 117, 93],
  [260, 56, 205, 95],
].map(([frequency, blend, phase, gain], i) => ({
  name: text.presets[i]!,
  color: i,
  frequency: frequency!,
  blend: blend!,
  phase: phase!,
  gain: gain!,
}))

export const colors = ['#654ce4', '#049c92', '#df752c', '#367edb', '#a043ce', '#d74070']
export function valid(s: Signal) {
  return (
    s &&
    typeof s.name === 'string' &&
    s.name.length <= 40 &&
    Number.isInteger(s.color) &&
    !!colors[s.color] &&
    params.every((p) => Number.isFinite(s[p]) && s[p] >= ranges[p][0] && s[p] <= ranges[p][1])
  )
}
export function value(p: Param, v: number) {
  return v + (p === 'frequency' ? ' ' + text.hz : p === 'phase' ? '°' : '%')
}
export const levels = (s: Signal) =>
  [0.59, ...[0.27, 0.15, 0.09, 0.05, 0.03].map((v) => (v * s.blend) / 100)].map(
    (v) => (v * s.gain) / 100,
  )
export function oscillator(s: Signal) {
  const amps = levels(s),
    rate = (2 * Math.PI * s.frequency) / 100,
    phase = (s.phase * Math.PI) / 180
  return (t: number, offset = 0) => {
    const x = t * rate
    let sum = Math.sin(x) * amps[0]!
    for (let i = 1; i < amps.length; i++) sum += amps[i]! * Math.sin(x * (i + 1) + phase + offset)
    return sum
  }
}

export class Tone {
  private ctx?: AudioContext
  private gain?: GainNode
  private source?: OscillatorNode
  async start(s: Signal) {
    const ctx = (this.ctx ??= new AudioContext())
    await ctx.resume()
    this.gain = ctx.createGain()
    this.gain.gain.value = 0
    this.source = ctx.createOscillator()
    this.source.connect(this.gain).connect(ctx.destination)
    this.change(s)
    this.source.start()
  }
  change(s: Signal) {
    if (!this.source || !this.ctx) return
    const amplitudes = levels(s),
      a = (s.phase * Math.PI) / 180
    const cos = new Float32Array(7),
      sin = new Float32Array(7)
    amplitudes.forEach((v, i) => {
      cos[i + 1] = i ? v * Math.sin(a) : 0
      sin[i + 1] = i ? v * Math.cos(a) : v
    })
    const now = this.ctx.currentTime
    this.source.setPeriodicWave(this.ctx.createPeriodicWave(cos, sin, { disableNormalization: true }))
    this.source.frequency.setTargetAtTime(s.frequency, now, 0.008)
    this.gain?.gain.setTargetAtTime(0.12, now, 0.008)
  }
  stop() {
    if (!this.source || !this.ctx) return
    const now = this.ctx.currentTime
    this.gain?.gain.setTargetAtTime(0, now, 0.006)
    this.source.stop(now + 0.04)
    this.source = undefined
  }
}

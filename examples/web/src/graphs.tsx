import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react'
import { colors, levels, oscillator, Tone, value, type Signal } from './signals.js'
import { text } from './strings.js'
import { Icon } from './icons.js'

export function tint(s: Signal) {
  const color = colors[s.color]!
  return {
    '--signal': 'light-dark(' + color + ',color-mix(in srgb,' + color + ' 63%,white))',
  } as CSSProperties
}
export const Mini = memo(function Mini({ signal }: { signal: Signal }) {
  const sample = oscillator(signal)
  const path = Array.from(
    { length: 121 },
    (_, i) => (i ? 'L' : 'M') + i + ',' + (35 - 32 * sample(i / 120)).toFixed(1),
  ).join('')
  return (
    <svg
      style={tint(signal)}
      aria-hidden="true"
      className="lab-mini"
      viewBox="0 0 120 70"
      preserveAspectRatio="none"
    >
      <path
        d={path}
        vectorEffect="non-scaling-stroke"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  )
})

function paint(canvas: HTMLCanvasElement, s: Signal) {
  const c = canvas.getContext('2d')
  if (!c) return
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  if (!w || !h) return
  const win = canvas.ownerDocument.defaultView!
  const scale = Math.min(3, win.devicePixelRatio || 1)
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  c.scale(scale, scale)
  const count = Math.max(360, Math.round(w * 1.35)),
    fn = oscillator(s)
  c.strokeStyle = win.getComputedStyle(canvas).color
  c.lineJoin = 'round'
  for (let trail = 12; trail >= 0; trail--) {
    c.beginPath()
    c.globalAlpha = trail === 0 ? 1 : 0.27 - 0.012 * trail
    c.lineWidth = trail === 0 ? 2.45 : 1
    for (let i = 0; i <= count; i++) {
      const t = i / count
      const y = h * (0.5 - 0.46 * fn(t, 0.145 * trail))
      if (i) c.lineTo(t * w, y)
      else c.moveTo(0, y)
    }
    c.stroke()
  }
}

function Chart({ signal }: { signal: Signal }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const readout = useRef<HTMLOutputElement>(null)
  const point = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current!
    const draw = () => paint(canvas, signal)
    let frame = 0
    const observer = new ResizeObserver(() => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          draw()
        })
    })
    observer.observe(canvas)
    const theme = new MutationObserver(draw)
    const field = canvas.closest('.dx-surface')
    if (field) theme.observe(field, { attributes: true, attributeFilter: ['data-dex-theme'] })
    draw()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      theme.disconnect()
    }
  }, [signal])
  const inspect = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const t = (e.clientX - r.left) / r.width,
      amp = oscillator(signal)(t)
    const label = readout.current!,
      dot = point.current!
    dot.hidden = label.hidden = false
    dot.style.left = t * 100 + '%'
    dot.style.top = (0.5 - 0.46 * amp) * 100 + '%'
    label.style.left = Math.max(0, Math.min(r.width - 118, r.width * t - 55)) + 'px'
    label.textContent = (10 * t).toFixed(2) + ' ' + text.ms + '  ·  ' + amp.toFixed(2)
  }
  return (
    <div className="lab-chart">
      <div className="lab-axis">
        <i>+1</i>
        <i>0</i>
        <i>−1</i>
      </div>
      <div className="lab-grid">
        <canvas
          ref={ref}
          aria-label={text.chart + ' · ' + value('frequency', signal.frequency)}
          role="img"
          onPointerMove={inspect}
          onPointerLeave={() => {
            point.current!.hidden = readout.current!.hidden = true
          }}
        />
        <span hidden className="lab-marker" ref={point} />
        <output hidden ref={readout} />
      </div>
      <div className="lab-time">
        {[0, 2, 4, 6, 8, 10].map((v) => (
          <i key={v}>{v + ' ' + text.ms}</i>
        ))}
      </div>
    </div>
  )
}

export function Scope({ signal, title }: { signal: Signal; title: string }) {
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState(false)
  const [tone] = useState(() => new Tone())
  useEffect(() => tone.change(signal), [tone, signal])
  useEffect(() => {
    const stop = () => tone.stop()
    window.addEventListener('pagehide', stop)
    return () => {
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [tone])
  const toggle = async () => {
    if (playing) {
      tone.stop()
      setPlaying(false)
      return
    }
    try {
      await tone.start(signal)
      setPlaying(true)
      setError(false)
    } catch {
      setError(true)
    }
  }
  return (
    <article className="lab-scope" style={tint(signal)}>
      <div className="lab-heading">
        <div>
          <h1>{title}</h1>
          <p>
            <span className="lab-pitch">{value('frequency', signal.frequency)}</span>
            <span>{text.waveform}</span>
          </p>
        </div>
        <button className="lab-play" type="button" onClick={toggle} aria-pressed={playing}>
          <Icon name={playing ? 'stop' : 'play'} size={15} />
          {playing ? text.stop : text.play}
        </button>
      </div>
      {error && <p role="status">{text.toneUnavailable}</p>}
      <Chart signal={signal} />
    </article>
  )
}

export function Spectrum({ signal }: { signal: Signal }) {
  return (
    <div className="lab-spectrum" style={tint(signal)}>
      <div className="lab-legend">
        <strong>{text.harmonics}</strong>
        <span>{value('frequency', signal.frequency)}</span>
      </div>
      <div className="lab-bars" role="list">
        {levels(signal).map((v, i) => (
          <div
            className="lab-bar"
            role="listitem"
            key={i}
            title={value('frequency', signal.frequency * (i + 1)) + ' · ' + v.toFixed(3)}
          >
            <div className="lab-column">
              <i style={{ height: Math.max(0.5, (v / 0.6) * 100) + '%', opacity: 1 - i * 0.085 }} />
            </div>
            <span>{i + 1}×</span>
            <small>{value('frequency', signal.frequency * (i + 1))}</small>
          </div>
        ))}
      </div>
    </div>
  )
}

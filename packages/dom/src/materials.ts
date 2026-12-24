/** Opt-in renderers. Import from @dexagonal/panels-dom/materials. */
import { limit, type Background, type BackgroundContext } from './appearance.js'
import { FrameClock } from './timing.js'
export { panelBackground } from './panel-background.js'

export const aurora = `
precision highp float;
varying vec2 uv;
uniform float time;
void main(){
 float x=uv.x+0.03*sin(time+4.0*uv.y);
 float y=uv.y-.44-.19*sin(5.5*x+.5*time)-.08*cos(8.0*x-.7*time);
 float fold=y+.24*sin(4.5*x+.42*time+2.35*y)-.15*cos(2.0*x-.22*time);
 float edge=fold+.045*sin(x*8.3+.38*time);
 vec3 ink=vec3(.045,.044,.16);
 vec3 c=mix(ink,vec3(.32,.19,.83),.09+.65*exp(-y*y/.09));
 c=mix(c,vec3(.09,.89,.98),.88*exp(-pow(abs(fold+.15),2.)/.031-(x-.22)*(x-.22)/.17));
 c=mix(c,vec3(.98,.33,.79),.91*exp(-pow(abs(edge-.11),2.)/.034-(x-.79)*(x-.79)/.13));
 float lines=pow(.5+.5*cos(edge*165.+1.4*sin(7.*x+time)),9.)*exp(-edge*edge/.011);
 c=mix(c,vec3(.98,.86,1.),.55*exp(-edge*edge/.001)+.25*lines);
 gl_FragColor=vec4(c,1.);
}`
const fallback = 'linear-gradient(130deg,#141233,#5340b8 45%,#237498 78%,#22133e)'

function program(gl: WebGLRenderingContext, fragment: string) {
  const p = gl.createProgram()
  if (!p) return
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)
    if (!shader) return false
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(p, shader)
    gl.deleteShader(shader)
    return true
  }
  const vertex = 'attribute vec2 v;varying vec2 uv;void main(){uv=.5+.5*v;gl_Position=vec4(v,0.,1.);}'
  if (!compile(gl.VERTEX_SHADER, vertex) || !compile(gl.FRAGMENT_SHADER, fragment)) {
    gl.deleteProgram(p)
    return
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    gl.deleteProgram(p)
    return
  }
  const buffer = gl.createBuffer()
  if (!buffer) {
    gl.deleteProgram(p)
    return
  }
  gl.useProgram(p)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const v = gl.getAttribLocation(p, 'v')
  gl.enableVertexAttribArray(v)
  gl.vertexAttribPointer(v, 2, gl.FLOAT, false, 0, 0)
  const clock = gl.getUniformLocation(p, 'time'),
    size = gl.getUniformLocation(p, 'resolution')
  return {
    draw(t: number) {
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight
      gl.viewport(0, 0, w, h)
      gl.uniform2f(size, w, h)
      gl.uniform1f(clock, t)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose() {
      gl.deleteBuffer(buffer)
      gl.deleteProgram(p)
    },
  }
}

function visibility(element: HTMLElement, change: (active: boolean) => void) {
  const doc = element.ownerDocument
  let visible = false,
    disposed = false
  const update = () => {
    if (!disposed) change(visible && !doc.hidden)
  }
  const observer = new doc.defaultView!.IntersectionObserver(([entry]) => {
    visible = !!entry?.isIntersecting
    update()
  })
  observer.observe(element)
  doc.addEventListener('visibilitychange', update)
  return () => {
    disposed = true
    observer.disconnect()
    doc.removeEventListener('visibilitychange', update)
  }
}

export interface ShaderOptions {
  /** Trusted WebGL 1 fragment. Uniforms: time (seconds), resolution (pixels) and varying uv (0…1). */
  fragment?: string
  speed?: number
  fps?: number
  fallback?: string
}
export function shaderBackground(options: ShaderOptions = {}): Background {
  return ({ element, motion, transparency }: BackgroundContext) => {
    element.style.background = options.fallback ?? fallback
    if (!motion || !transparency) return
    const doc = element.ownerDocument,
      win = doc.defaultView!
    const canvas = doc.createElement('canvas')
    let gl: WebGLRenderingContext | null
    try {
      gl = canvas.getContext('webgl', {
        alpha: false,
        depth: false,
        antialias: false,
        powerPreference: 'low-power',
      })
    } catch {
      return
    }
    if (!gl) return
    const source = options.fragment ?? aurora
    let scene = program(gl, source)
    if (!scene) {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
      return
    }
    element.append(canvas)
    const clock = new FrameClock(limit(options.fps, 30, 1, 60))
    const speed = limit(options.speed, 1, 0, 12)
    let handle = 0,
      timer = 0,
      t = 0,
      active = false,
      drawn = false
    const stopLoop = () => {
      win.cancelAnimationFrame(handle)
      win.clearTimeout(timer)
      drawn = false
      clock.pause()
    }
    const schedule = () => {
      handle = win.requestAnimationFrame(tick)
    }
    const tick = (stamp: number, resize = false) => {
      if (!scene || !active) return
      const elapsed = clock.advance(stamp, resize)
      if (elapsed !== undefined) {
        t += speed * elapsed
        scene.draw(t)
        drawn = true
      }
      if (!speed) return
      const wait = clock.wait(stamp)
      if (wait > 50) timer = win.setTimeout(schedule, wait - 20)
      else schedule()
    }
    const refresh = () => {
      if (!active || !scene) return stopLoop()
      const { clientWidth: w, clientHeight: h } = element
      if (!w || !h) return stopLoop()
      const scale = Math.min(1.25, win.devicePixelRatio, 1600 / Math.max(w, h))
      const width = Math.max(1, Math.round(w * scale)),
        height = Math.max(1, Math.round(h * scale))
      if (drawn && canvas.width === width && canvas.height === height) return
      win.cancelAnimationFrame(handle)
      win.clearTimeout(timer)
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      tick(win.performance.now(), true)
    }
    const lost = (e: Event) => {
      e.preventDefault()
      scene = undefined
      canvas.hidden = true
      refresh()
    }
    const restore = () => {
      scene = program(gl, source)
      canvas.hidden = !scene
      refresh()
    }
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', restore)
    const resize = new win.ResizeObserver(refresh)
    resize.observe(element)
    const stop = visibility(element, (visible) => {
      active = visible
      refresh()
    })
    return () => {
      stop()
      resize.disconnect()
      active = false
      stopLoop()
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restore)
      scene?.dispose()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
      canvas.remove()
    }
  }
}

/** Muted looping video, with a static background when unavailable or paused. */
export function videoBackground(src: string, poster: string): Background {
  return ({ element, motion, transparency }) => {
    element.style.background = poster
    if (!motion || !transparency) return
    const video = element.ownerDocument.createElement('video')
    video.muted = video.loop = video.playsInline = true
    video.preload = 'none'
    video.src = src
    video.hidden = true
    video.onplaying = () => {
      video.hidden = false
    }
    video.onerror = () => {
      video.hidden = true
    }
    element.append(video)
    const stop = visibility(element, (on) => {
      if (on) void video.play().catch(() => {})
      else video.pause()
    })
    return () => {
      stop()
      video.pause()
      video.removeAttribute('src')
      video.load()
      video.remove()
    }
  }
}

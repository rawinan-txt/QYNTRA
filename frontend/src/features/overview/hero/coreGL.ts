/**
 * Minimal WebGL1 renderer for the decorative Overview hero (no 3D engine dependency).
 * Runs inside a Web Worker on an OffscreenCanvas (coreWorker.ts), so context creation never blocks the UI thread.
 * One interleaved buffer, one program, additive point sprites. Callers own the animation policy:
 * start() / stop() run or pause the loop; renderStill() draws one frame; dispose() frees every GL resource.
 */
import { buildCore, particleCount, STRIDE } from './coreGeometry'

const VERT = `
attribute vec3 a_pos;
attribute float a_seed;
attribute float a_hue;
attribute float a_size;
attribute float a_alpha;
uniform float u_time;
uniform float u_aspect;
uniform float u_dpr;
uniform float u_zoom;
varying vec3 v_col;
varying float v_a;
mat3 rx(float a){ float c=cos(a), s=sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
mat3 ry(float a){ float c=cos(a), s=sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 rz(float a){ float c=cos(a), s=sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
void main(){
  vec3 p = a_pos * (1.0 + 0.018 * sin(u_time * 0.55 + a_seed * 6.2831));
  p = rx(0.55 + 0.08 * sin(u_time * 0.07)) * ry(0.35 * sin(u_time * 0.05)) * rz(u_time * 0.06) * p;
  float z = p.z + 3.1;
  vec2 proj = p.xy * (2.2 / z) * u_zoom;
  gl_Position = vec4(proj.x / u_aspect, proj.y, 0.0, 1.0);
  gl_PointSize = a_size * u_dpr * (3.3 / z);
  float depth = clamp((z - 2.1) / 2.0, 0.0, 1.0);
  float twinkle = 0.78 + 0.22 * sin(u_time * 1.1 + a_seed * 40.0);
  v_a = min(1.0, a_alpha * 1.35 * twinkle * mix(1.0, 0.3, depth));
  vec3 blue = vec3(0.31, 0.55, 1.0), cyan = vec3(0.22, 0.85, 0.9), violet = vec3(0.65, 0.55, 0.98);
  v_col = mix(mix(blue, cyan, smoothstep(0.0, 0.5, a_hue)), violet, smoothstep(0.5, 1.0, a_hue));
}`

const FRAG = `
precision mediump float;
varying vec3 v_col;
varying float v_a;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  a *= a * v_a;
  gl_FragColor = vec4(v_col * a, a);
}`

export interface CoreRenderer {
  resize(cssWidth: number, cssHeight: number, dpr: number): void
  start(): void
  stop(): void
  renderStill(): void
  readonly running: boolean
  dispose(): void
}

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type)
  if (!s) return null
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { gl.deleteShader(s); return null }
  return s
}

/** Returns null when WebGL is unavailable, only software-rendered, or fails to initialise (caller shows the fallback). */
export type CoreCanvas = HTMLCanvasElement | OffscreenCanvas

export function createCore(canvas: CoreCanvas, onLost: () => void): CoreRenderer | null {
  let gl: WebGLRenderingContext | null
  try {
    gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, depth: false, stencil: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true }) as WebGLRenderingContext | null
  } catch { gl = null }
  if (!gl) return null
  const g = gl
  const vs = compile(g, g.VERTEX_SHADER, VERT)
  const fs = compile(g, g.FRAGMENT_SHADER, FRAG)
  const prog = g.createProgram()
  if (!vs || !fs || !prog) { if (vs) g.deleteShader(vs); if (fs) g.deleteShader(fs); if (prog) g.deleteProgram(prog); return null }
  g.attachShader(prog, vs); g.attachShader(prog, fs); g.linkProgram(prog)
  if (!g.getProgramParameter(prog, g.LINK_STATUS)) { g.deleteShader(vs); g.deleteShader(fs); g.deleteProgram(prog); return null }
  const buf = g.createBuffer()
  if (!buf) { g.deleteProgram(prog); return null }

  const u = (n: string) => g.getUniformLocation(prog, n)
  const uTime = u('u_time'), uAspect = u('u_aspect'), uDpr = u('u_dpr'), uZoom = u('u_zoom')
  const attrs: [string, number, number][] = [['a_pos', 3, 0], ['a_seed', 1, 3], ['a_hue', 1, 4], ['a_size', 1, 5], ['a_alpha', 1, 6]]

  let count = 0, w = 1, h = 1, dpr = 1
  let raf = 0, running = false, disposed = false, lost = false
  let elapsed = 6 // seconds of animation time accumulated (non-zero so the still frame is a pleasant pose)
  let last = 0

  const upload = (n: number) => {
    const data = buildCore(n)
    count = n
    g.bindBuffer(g.ARRAY_BUFFER, buf)
    g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW)
  }

  g.useProgram(prog)
  g.bindBuffer(g.ARRAY_BUFFER, buf)
  for (const [name, size, off] of attrs) {
    const loc = g.getAttribLocation(prog, name)
    if (loc < 0) continue
    g.enableVertexAttribArray(loc)
    g.vertexAttribPointer(loc, size, g.FLOAT, false, STRIDE * 4, off * 4)
  }
  g.disable(g.DEPTH_TEST)
  g.enable(g.BLEND)
  g.blendFunc(g.ONE, g.ONE)

  const draw = () => {
    if (disposed || lost || count === 0) return
    g.viewport(0, 0, canvas.width, canvas.height)
    g.clearColor(0, 0, 0, 0)
    g.clear(g.COLOR_BUFFER_BIT)
    g.uniform1f(uTime, elapsed)
    g.uniform1f(uAspect, w / Math.max(1, h))
    g.uniform1f(uDpr, dpr)
    g.uniform1f(uZoom, Math.min(1.15, Math.max(0.75, h / 300)))
    g.drawArrays(g.POINTS, 0, count)
  }

  const tick = (t: number) => {
    if (!running) return
    if (last) elapsed += Math.min(0.1, (t - last) / 1000) // clamp gaps (tab switches) so motion never jumps
    last = t
    draw()
    raf = requestAnimationFrame(tick)
  }

  const onContextLost = (e: Event) => { e.preventDefault(); lost = true; running = false; cancelAnimationFrame(raf); onLost() }
  ;(canvas as EventTarget).addEventListener('webglcontextlost', onContextLost)

  return {
    get running() { return running },
    resize(cssW, cssH, ratio) {
      w = Math.max(1, cssW); h = Math.max(1, cssH); dpr = Math.min(1.5, Math.max(1, ratio))
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
      const want = particleCount(w, h)
      if (count === 0 || Math.abs(want - count) / count > 0.25) upload(want)
      draw()
    },
    start() {
      if (running || disposed || lost) return
      running = true; last = 0
      raf = requestAnimationFrame(tick)
    },
    stop() { running = false; cancelAnimationFrame(raf) },
    renderStill() { draw() },
    dispose() {
      if (disposed) return
      disposed = true; running = false; cancelAnimationFrame(raf)
      ;(canvas as EventTarget).removeEventListener('webglcontextlost', onContextLost)
      if (!lost) {
        g.deleteBuffer(buf); g.detachShader(prog, vs); g.detachShader(prog, fs)
        g.deleteShader(vs); g.deleteShader(fs); g.deleteProgram(prog)
        g.getExtension('WEBGL_lose_context')?.loseContext()
      }
      canvas.width = 1; canvas.height = 1
    },
  }
}

/**
 * Golden Particle Core: a raw WebGL1 renderer for the decorative Overview coin (no 3D engine dependency).
 * Runs in a Web Worker on an OffscreenCanvas (coreWorker.ts), so context creation and frames never block the UI.
 *
 * Two programs: the coin (lathe mesh, per-pixel engraving, GGX specular against a procedural studio environment,
 * proof finish: mirror field, frosted relief) and the dust (additive point sprites with short trails, depth-tested
 * so the coin hides particles behind it). Callers own the animation policy: start()/stop(), renderStill(),
 * pointer(), dispose() frees every GL resource.
 */
import { buildCoin, buildDust, COIN_STRIDE, DUST_STRIDE, dustCount, FIELD_RADIUS } from './coinGeometry'
import { damp, dprFor, easeOutCubic, fitScale, mul3, perspective, rotX, rotY, rotZ, spinAngle, type HeroQuality } from './coinMath'

const FOV = (26 * Math.PI) / 180
const CAM_Z = 5.4

const COIN_VERT = `
attribute vec3 a_pos;
attribute vec3 a_nrm;
attribute float a_part;
uniform mat4 u_proj;
uniform mat3 u_model;
uniform float u_scale;
uniform float u_camz;
varying vec3 v_lpos;
varying vec3 v_wpos;
varying vec3 v_wnrm;
varying vec3 v_ax;
varying vec3 v_ay;
varying vec3 v_az;
varying float v_part;
void main(){
  vec3 w = u_model * (a_pos * u_scale);
  v_lpos = a_pos; v_wpos = w; v_wnrm = u_model * a_nrm; v_part = a_part;
  v_ax = u_model[0]; v_ay = u_model[1]; v_az = u_model[2];
  gl_Position = u_proj * vec4(w - vec3(0.0, 0.0, u_camz), 1.0);
}`

const COIN_FRAG = (deriv: boolean) => `${deriv ? '#extension GL_OES_standard_derivatives : enable\n' : ''}
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 v_lpos;
varying vec3 v_wpos;
varying vec3 v_wnrm;
varying vec3 v_ax;
varying vec3 v_ay;
varying vec3 v_az;
varying float v_part;
uniform float u_exposure;
uniform float u_fade;
uniform float u_camz;
const float PI = 3.14159265;
const float FIELD = ${FIELD_RADIUS.toFixed(3)};
${deriv ? 'float fw(float x){ return fwidth(x); }\nfloat fw2(vec2 p){ return max(fwidth(p.x), fwidth(p.y)); }' : 'float fw(float x){ return 0.0; }\nfloat fw2(vec2 p){ return 0.004; }'}

float sdOct(vec2 p, float r){
  const vec3 k = vec3(-0.9238795325, 0.3826834323, 0.4142135623);
  p = abs(p);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= 2.0 * min(dot(vec2(-k.x, k.y), p), 0.0) * vec2(-k.x, k.y);
  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
  return length(p) * sign(p.y);
}
float sdSeg(vec2 p, vec2 a, vec2 b){
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}
/* The original QYNTRA mark: an octagonal ring whose tail cuts through it, plus a small centre diamond. */
float emblem(vec2 p){
  float ring = abs(sdOct(p, 0.40)) - 0.072;
  float tail = sdSeg(p, vec2(0.13, -0.13), vec2(0.53, -0.53)) - 0.062;
  float cut = sdSeg(p, vec2(0.05, -0.05), vec2(0.62, -0.62)) - 0.10;
  ring = max(ring, -cut);
  float gem = (abs(p.x) + abs(p.y)) - 0.075;
  return min(min(ring, tail), gem);
}
/* Relief height on the front field. Chiselled (V-section) emblem, domed beads, engraved dial ticks and ring. */
float hFront(vec2 p, float aa){
  float r = length(p), a = atan(p.y, p.x);
  float h = clamp(-emblem(p) / 0.058, 0.0, 1.0);
  float cb = 2.0 * PI / 84.0;
  float ab = mod(a + cb * 0.5, cb) - cb * 0.5;
  float bead = length(vec2(r - 0.79, ab * r)) - 0.0115;
  h = max(h, 0.55 * sqrt(clamp(-bead / 0.0115, 0.0, 1.0)));
  float ct = 2.0 * PI / 60.0;
  float at = mod(a + ct * 0.5, ct) - ct * 0.5;
  float major = step(abs(mod(floor((a + ct * 0.5) / ct), 5.0)), 0.5);
  float inner = mix(0.655, 0.615, major);
  float tick = step(abs(at * r), mix(0.0032, 0.0045, major)) * step(inner, r) * step(r, 0.695);
  h -= 0.35 * tick;
  h -= 0.4 * (1.0 - smoothstep(0.0, 0.006, abs(r - 0.735)));
  h += 0.0035 * sin(r * 520.0) * (1.0 - smoothstep(0.2, 0.7, aa * 520.0)); // faint lathe lines, faded before they alias
  return h;
}
/* Back: a guilloché rosette inside the same bead border, with a small engraved octagon at the centre. */
float hBack(vec2 p, float aa){
  float r = length(p), a = atan(p.y, p.x);
  float cb = 2.0 * PI / 84.0;
  float ab = mod(a + cb * 0.5, cb) - cb * 0.5;
  float bead = length(vec2(r - 0.79, ab * r)) - 0.0115;
  float h = 0.55 * sqrt(clamp(-bead / 0.0115, 0.0, 1.0));
  float ph = 46.0 * r + 3.2 * sin(12.0 * a + 9.0 * r);
  float fade = (1.0 - smoothstep(0.25, 0.8, aa * 46.0)) * smoothstep(0.70, 0.64, r) * smoothstep(0.08, 0.16, r);
  h += 0.35 * (0.5 + 0.5 * cos(ph)) * fade;
  h -= 0.4 * (1.0 - smoothstep(0.0, 0.006, abs(r - 0.735)));
  h = max(h, clamp(-(abs(sdOct(p, 0.09)) - 0.018) / 0.018, 0.0, 1.0));
  return h;
}
float relief(vec2 p, bool front, float aa){ return front ? hFront(p, aa) : hBack(p, aa); }

vec3 envMap(vec3 d, float rough){
  float k = mix(260.0, 7.0, rough);
  float lobe = mix(1.0, 0.32, rough);
  vec3 c = mix(vec3(0.008, 0.011, 0.020), vec3(0.030, 0.040, 0.066), smoothstep(-0.6, 0.8, d.y));
  c += vec3(1.00, 0.93, 0.80) * 3.4 * lobe * exp((dot(d, normalize(vec3(-0.55, 0.62, 0.56))) - 1.0) * k);
  c += vec3(0.72, 0.80, 1.00) * 1.15 * lobe * exp((dot(d, normalize(vec3(0.90, 0.08, 0.42))) - 1.0) * k * 1.6);
  c += vec3(1.00, 0.74, 0.40) * 1.6 * lobe * exp((dot(d, normalize(vec3(0.25, 0.30, -1.0))) - 1.0) * k * 0.6);
  // Large near-frontal softbox: a broad sheen that sweeps across the mirror field as the coin turns.
  float sb = dot(d, normalize(vec3(-0.30, 0.42, 0.86)));
  c += vec3(1.00, 0.92, 0.78) * 0.62 * smoothstep(0.80 - rough * 0.45, 0.95, sb) * (1.0 - 0.45 * rough);
  c += vec3(0.90, 0.84, 0.72) * 0.22 * smoothstep(0.55, 0.98, d.y);
  c += vec3(0.30, 0.20, 0.08) * 0.32 * exp(-abs(d.y + 0.18) * 6.0);
  return c;
}
float ggx(float nh, float a){ float a2 = a * a; float d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

void main(){
  vec3 n = normalize(v_wnrm);
  float rough = 0.30;
  float cavity = 1.0;
  bool face = abs(v_part - 1.0) > 0.5;
  if (face) {
    bool front = v_part < 0.5;
    vec2 uv = front ? vec2(v_lpos.x, -v_lpos.z) : vec2(-v_lpos.x, -v_lpos.z);
    float r = length(uv);
    if (r < FIELD) {
      float aa = fw2(uv);
      float e = clamp(aa, 0.0016, 0.02);
      float h = relief(uv, front, aa);
      float gx = (relief(uv + vec2(e, 0.0), front, aa) - h) / e;
      float gy = (relief(uv + vec2(0.0, e), front, aa) - h) / e;
      float k = 0.030;
      float sy = front ? 1.0 : -1.0;
      vec3 ln = normalize(vec3(-gx * k, sy, gy * k));
      ln.x = front ? ln.x : -ln.x;
      n = normalize(v_ax * ln.x + v_ay * ln.y + v_az * ln.z);
      float raised = clamp(h, 0.0, 1.0);
      rough = mix(0.07, 0.42, smoothstep(0.02, 0.2, raised));
      cavity = 1.0 + min(h, 0.0) * 1.1;
    } else {
      rough = 0.26;
    }
  } else if (abs(v_lpos.y) < 0.052) {
    float ang = atan(v_lpos.z, v_lpos.x);
    float ph = ang * 220.0;
    float fade = 1.0 - smoothstep(0.35, 0.9, fw(ph) / 6.2832);
    vec3 t = v_ax * -sin(ang) + v_az * cos(ang);
    n = normalize(n + t * 0.42 * sin(ph) * fade);
    rough = 0.34;
    cavity = 0.88 + 0.12 * (0.5 + 0.5 * cos(ph));
  }
  vec3 cam = vec3(0.0, 0.0, u_camz);
  vec3 v = normalize(cam - v_wpos);
  float nv = max(dot(n, v), 0.0);
  vec3 f0 = vec3(1.0, 0.76, 0.31);
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - nv, 5.0);
  vec3 col = envMap(reflect(-v, n), rough) * F;
  vec3 L = normalize(vec3(-0.5, 0.7, 0.6));
  vec3 hv = normalize(L + v);
  float nl = max(dot(n, L), 0.0);
  float a = max(rough * rough, 0.02);
  float vis = 0.25 / max(0.08, nl * nv + 0.08);
  col += vec3(1.0, 0.92, 0.78) * 1.35 * ggx(max(dot(n, hv), 0.0), a) * vis * nl * F;
  col += f0 * 0.022;
  col *= cavity;
  col = aces(col * u_exposure);
  col = pow(col, vec3(1.0 / 2.2));
  gl_FragColor = vec4(col * u_fade, u_fade);
}`

const DUST_VERT = `
attribute float a_a0;
attribute float a_rad;
attribute float a_y;
attribute float a_speed;
attribute float a_size;
attribute float a_seed;
attribute float a_trail;
uniform mat4 u_proj;
uniform mat3 u_ring;
uniform float u_time;
uniform float u_scale;
uniform float u_camz;
uniform float u_px;
uniform float u_fade;
varying float v_a;
varying vec3 v_col;
void main(){
  float ang = a_a0 + u_time * a_speed - a_trail * 0.05;
  vec3 p = vec3(cos(ang) * a_rad, a_y + 0.025 * sin(u_time * 0.5 + a_seed * 31.0), sin(ang) * a_rad);
  vec3 w = u_ring * p * u_scale;
  vec4 clip = u_proj * vec4(w - vec3(0.0, 0.0, u_camz), 1.0);
  gl_Position = clip;
  float tr = 1.0 - a_trail;
  gl_PointSize = max(1.0, a_size * u_px * (1.0 - 0.6 * a_trail) / clip.w);
  float twinkle = 0.65 + 0.35 * sin(u_time * (0.7 + a_seed) + a_seed * 50.0);
  float depth = smoothstep(-1.6, 1.4, w.z / max(u_scale, 0.001));
  // Keep the emblem legible: particles passing in front of the coin face are strongly dimmed.
  float overCoin = step(0.0, w.z) * (1.0 - smoothstep(0.85, 1.12, length(w.xy) / max(u_scale, 0.001)));
  v_a = (0.30 + 0.70 * twinkle) * tr * mix(0.3, 1.0, depth) * mix(1.0, 0.18, overCoin) * u_fade;
  v_col = mix(vec3(1.0, 0.70, 0.30), vec3(1.0, 0.93, 0.72), a_seed);
}`

const DUST_FRAG = `
precision mediump float;
varying float v_a;
varying vec3 v_col;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.05, d);
  a = a * a * v_a;
  gl_FragColor = vec4(v_col * a, a);
}`

export interface CoinRenderer {
  resize(cssWidth: number, cssHeight: number, dpr: number): void
  start(): void
  stop(): void
  renderStill(): void
  /** Pointer position in the hero, each axis in [-1, 1]; `inside` false eases back to rest. */
  pointer(x: number, y: number, inside: boolean): void
  readonly running: boolean
  dispose(): void
}

export type CoinCanvas = HTMLCanvasElement | OffscreenCanvas

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type)
  if (!s) return null
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { gl.deleteShader(s); return null }
  return s
}

function link(gl: WebGLRenderingContext, vsSrc: string, fsSrc: string) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc)
  const prog = gl.createProgram()
  const free = () => { if (vs) gl.deleteShader(vs); if (fs) gl.deleteShader(fs); if (prog) gl.deleteProgram(prog) }
  if (!vs || !fs || !prog) { free(); return null }
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { free(); return null }
  return { prog, free }
}

/** Returns null when WebGL is unavailable, only software-rendered, or fails to initialise (caller shows the fallback). */
export function createCoin(canvas: CoinCanvas, initialQuality: HeroQuality, onLost: () => void): CoinRenderer | null {
  let quality = initialQuality
  let gl: WebGLRenderingContext | null
  try {
    gl = canvas.getContext('webgl', { alpha: true, antialias: quality === 'high', premultipliedAlpha: true, depth: true, stencil: false, powerPreference: 'default', failIfMajorPerformanceCaveat: true }) as WebGLRenderingContext | null
  } catch { gl = null }
  if (!gl) return null
  const g = gl
  const deriv = !!g.getExtension('OES_standard_derivatives')
  const coinP = link(g, COIN_VERT, COIN_FRAG(deriv))
  const dustP = link(g, DUST_VERT, DUST_FRAG)
  if (!coinP || !dustP) { coinP?.free(); dustP?.free(); return null }

  const mesh = buildCoin(quality === 'high' ? 180 : 112)
  const coinVbo = g.createBuffer(), coinIbo = g.createBuffer(), dustVbo = g.createBuffer()
  if (!coinVbo || !coinIbo || !dustVbo) { coinP.free(); dustP.free(); return null }
  g.bindBuffer(g.ARRAY_BUFFER, coinVbo); g.bufferData(g.ARRAY_BUFFER, mesh.vertices, g.STATIC_DRAW)
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, coinIbo); g.bufferData(g.ELEMENT_ARRAY_BUFFER, mesh.indices, g.STATIC_DRAW)
  const indexCount = mesh.indices.length
  let dustPoints = 0
  const uploadDust = () => {
    const { heads, trail } = dustCount(quality)
    const data = buildDust(heads, trail)
    dustPoints = data.length / DUST_STRIDE
    g.bindBuffer(g.ARRAY_BUFFER, dustVbo); g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW)
  }
  uploadDust()

  const loc = (p: WebGLProgram, names: string[]) => Object.fromEntries(names.map((n) => [n, g.getUniformLocation(p, n)]))
  const cu = loc(coinP.prog, ['u_proj', 'u_model', 'u_scale', 'u_camz', 'u_exposure', 'u_fade'])
  const du = loc(dustP.prog, ['u_proj', 'u_ring', 'u_time', 'u_scale', 'u_camz', 'u_px', 'u_fade'])
  const coinAttrs: [string, number, number][] = [['a_pos', 3, 0], ['a_nrm', 3, 3], ['a_part', 1, 6]]
  const dustAttrs: [string, number, number][] = [['a_a0', 1, 0], ['a_rad', 1, 1], ['a_y', 1, 2], ['a_speed', 1, 3], ['a_size', 1, 4], ['a_seed', 1, 5], ['a_trail', 1, 6]]
  const bindAttrs = (p: WebGLProgram, attrs: [string, number, number][], stride: number, on: boolean) => {
    for (const [name, size, off] of attrs) {
      const l = g.getAttribLocation(p, name)
      if (l < 0) continue
      if (on) { g.enableVertexAttribArray(l); g.vertexAttribPointer(l, size, g.FLOAT, false, stride * 4, off * 4) }
      else g.disableVertexAttribArray(l)
    }
  }

  // Dust ring: nearly edge-on, slightly rolled, so it reads as an orbit around the coin.
  const ring = mul3(rotZ(-0.2), rotX(0.32))
  let w = 1, h = 1, dpr = 1
  let raf = 0, running = false, disposed = false, lost = false
  let t = 0, intro = 0, last = 0
  let px = 0, py = 0, tx = 0, ty = 0, hover = 0, hoverT = 0
  // Adaptive quality: if the first frames are slow on the high tier, drop to the low tier once.
  let slowFrames = 0, sampled = 0

  const draw = () => {
    if (disposed || lost) return
    const aspect = w / Math.max(1, h)
    const proj = perspective(FOV, aspect, 0.5, 20)
    const scale = fitScale(aspect, FOV, CAM_Z)
    const k = easeOutCubic(intro)
    const spin = spinAngle(t)
    const sway = 0.06 * Math.sin(t * 0.31)
    const model = mul3(mul3(rotX(0.1 + sway + py * 0.22), rotY(spin + px * 0.32)), rotX(Math.PI / 2))
    g.viewport(0, 0, canvas.width, canvas.height)
    g.clearColor(0, 0, 0, 0)
    g.clearDepth(1)
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT)

    g.useProgram(coinP.prog)
    g.enable(g.DEPTH_TEST); g.depthFunc(g.LEQUAL); g.depthMask(true)
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA)
    g.bindBuffer(g.ARRAY_BUFFER, coinVbo); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, coinIbo)
    bindAttrs(coinP.prog, coinAttrs, COIN_STRIDE, true)
    g.uniformMatrix4fv(cu.u_proj!, false, proj)
    g.uniformMatrix3fv(cu.u_model!, false, model)
    g.uniform1f(cu.u_scale!, scale * (0.94 + 0.06 * k))
    g.uniform1f(cu.u_camz!, CAM_Z)
    g.uniform1f(cu.u_exposure!, 1.18 * (0.75 + 0.25 * k) * (1 + 0.06 * hover))
    g.uniform1f(cu.u_fade!, k)
    g.drawElements(g.TRIANGLES, indexCount, g.UNSIGNED_SHORT, 0)
    bindAttrs(coinP.prog, coinAttrs, COIN_STRIDE, false)

    g.useProgram(dustP.prog)
    g.depthMask(false)
    g.blendFunc(g.ONE, g.ONE)
    g.bindBuffer(g.ARRAY_BUFFER, dustVbo)
    bindAttrs(dustP.prog, dustAttrs, DUST_STRIDE, true)
    g.uniformMatrix4fv(du.u_proj!, false, proj)
    g.uniformMatrix3fv(du.u_ring!, false, ring)
    g.uniform1f(du.u_time!, t + 40)
    g.uniform1f(du.u_scale!, scale)
    g.uniform1f(du.u_camz!, CAM_Z)
    g.uniform1f(du.u_px!, dpr * Math.min(1.4, h / 320) * 3.4)
    g.uniform1f(du.u_fade!, Math.max(0, (k - 0.25) / 0.75))
    g.drawArrays(g.POINTS, 0, dustPoints)
    bindAttrs(dustP.prog, dustAttrs, DUST_STRIDE, false)
    g.depthMask(true)
  }

  const applySize = () => {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
  }

  const tick = (now: number) => {
    if (!running) return
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0 // clamp gaps (tab switches) so motion never jumps
    last = now
    t += dt
    intro = Math.min(1, intro + dt / 1.4)
    px = damp(px, tx, 3.2, dt); py = damp(py, ty, 3.2, dt); hover = damp(hover, hoverT, 4, dt)
    if (quality === 'high' && sampled < 120 && dt > 0) {
      sampled++
      if (dt > 0.026) slowFrames++
      if (sampled === 120 && slowFrames > 30) { quality = 'low'; dpr = Math.min(dpr, 1); applySize(); uploadDust() }
    }
    draw()
    raf = requestAnimationFrame(tick)
  }

  const onContextLost = (e: Event) => { e.preventDefault(); lost = true; running = false; cancelAnimationFrame(raf); onLost() }
  ;(canvas as EventTarget).addEventListener('webglcontextlost', onContextLost)

  return {
    get running() { return running },
    resize(cssW, cssH, ratio) {
      w = Math.max(1, cssW); h = Math.max(1, cssH); dpr = dprFor(quality, ratio)
      applySize()
      draw()
    },
    start() {
      if (running || disposed || lost) return
      running = true; last = 0
      raf = requestAnimationFrame(tick)
    },
    stop() { running = false; cancelAnimationFrame(raf) },
    renderStill() {
      // A still frame is always complete: no half-faded intro, no pointer offset.
      if (!running) { intro = 1; px = py = 0; hover = 0 }
      draw()
    },
    pointer(x, y, inside) {
      tx = inside ? Math.max(-1, Math.min(1, x)) : 0
      ty = inside ? Math.max(-1, Math.min(1, y)) : 0
      hoverT = inside ? 1 : 0
    },
    dispose() {
      if (disposed) return
      disposed = true; running = false; cancelAnimationFrame(raf)
      ;(canvas as EventTarget).removeEventListener('webglcontextlost', onContextLost)
      if (!lost) {
        g.deleteBuffer(coinVbo); g.deleteBuffer(coinIbo); g.deleteBuffer(dustVbo)
        coinP.free(); dustP.free()
        g.getExtension('WEBGL_lose_context')?.loseContext()
      }
      canvas.width = 1; canvas.height = 1
    },
  }
}

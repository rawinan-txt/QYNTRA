import { useEffect, useRef, useState } from 'react'
import { shouldAnimate, useReducedMotion } from '../../../lib/motion'
import { pickQuality } from './coinMath'
import type { FromWorker, ToWorker } from './coreProtocol'
import { CoinFallback } from './CoinFallback'

/**
 * The decorative "Golden Particle Core": a 3D gold coin with an original QYNTRA emblem and an orbit of gold dust.
 * Not driven by prices, not a live feed, not a prediction. Animates only while Overview is active, the tab is
 * visible, the canvas is on screen and motion is allowed; otherwise it shows one finished still frame.
 */
export default function GoldenCore({ active }: { active: boolean }) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const core = useRef<{ send: (m: ToWorker, transfer?: Transferable[]) => void } | null>(null)
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState === 'visible')
  const [onScreen, setOnScreen] = useState(true)
  const reducedMotion = useReducedMotion()

  // Create / dispose the renderer in a worker. Each instance gets its own canvas element: a canvas can be transferred
  // to a worker only once (and React StrictMode mounts effects twice in development).
  useEffect(() => {
    const box = wrap.current
    if (!box) return
    if (typeof Worker === 'undefined' || typeof HTMLCanvasElement.prototype.transferControlToOffscreen !== 'function') {
      queueMicrotask(() => setFailed(true))
      return
    }
    const el = document.createElement('canvas')
    el.dataset.gqHero = ''
    el.dataset.animating = 'false'
    el.className = 'gq-coin-canvas block h-full w-full'
    box.appendChild(el)
    let worker: Worker
    try {
      worker = new Worker(new URL('./coreWorker.ts', import.meta.url), { type: 'module' })
    } catch {
      el.remove(); queueMicrotask(() => setFailed(true)); return
    }
    const send = (m: ToWorker, transfer: Transferable[] = []) => worker.postMessage(m, transfer)
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      if (e.data.type === 'failed') { el.remove(); setFailed(true) }
      else { el.dataset.initMs = String(e.data.initMs); el.dataset.ready = ''; setReady(true) }
    }
    worker.onerror = () => { el.remove(); setFailed(true) }
    const size = () => { const b = box.getBoundingClientRect(); return { width: b.width, height: b.height, dpr: window.devicePixelRatio || 1 } }
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
    const quality = pickQuality({ cores: nav.hardwareConcurrency, memoryGb: nav.deviceMemory, saveData: nav.connection?.saveData })
    el.dataset.quality = quality
    const off = el.transferControlToOffscreen()
    send({ type: 'init', canvas: off, quality, ...size() }, [off])
    const ro = new ResizeObserver(() => send({ type: 'resize', ...size() }))
    ro.observe(box)
    canvas.current = el
    core.current = { send }
    return () => { ro.disconnect(); send({ type: 'dispose' }); el.remove(); core.current = null; canvas.current = null; setReady(false) }
  }, [])

  useEffect(() => {
    const on = () => setVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])

  useEffect(() => {
    const box = wrap.current
    if (!box || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => setOnScreen(entries[0]?.isIntersecting ?? true), { threshold: 0.05 })
    io.observe(box)
    return () => io.disconnect()
  }, [])

  const animate = shouldAnimate({ active, visible, onScreen, reducedMotion })
  useEffect(() => {
    const r = core.current
    if (!r || !ready || failed) return
    r.send({ type: 'animate', on: animate })
    if (canvas.current) canvas.current.dataset.animating = String(animate)
  }, [animate, ready, failed])

  // Pointer-responsive tilt: listens on the whole hero, normalised to the coin stage, at most one message per frame.
  useEffect(() => {
    const box = wrap.current
    const hero = box?.closest('section')
    if (!box || !hero || !animate || !ready || failed) return
    let frame = 0
    let pending: ToWorker | null = null
    const flush = () => { frame = 0; if (pending) core.current?.send(pending); pending = null }
    const queue = (m: ToWorker) => { pending = m; if (!frame) frame = requestAnimationFrame(flush) }
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
      const b = box.getBoundingClientRect()
      queue({ type: 'pointer', x: ((e.clientX - b.left) / b.width) * 2 - 1, y: ((e.clientY - b.top) / b.height) * 2 - 1, inside: true })
    }
    const leave = () => queue({ type: 'pointer', x: 0, y: 0, inside: false })
    hero.addEventListener('pointermove', move)
    hero.addEventListener('pointerleave', leave)
    return () => {
      hero.removeEventListener('pointermove', move)
      hero.removeEventListener('pointerleave', leave)
      cancelAnimationFrame(frame)
      core.current?.send({ type: 'pointer', x: 0, y: 0, inside: false })
    }
  }, [animate, ready, failed])

  return (
    <div ref={wrap} className="pointer-events-none absolute inset-0" aria-hidden="true">
      {failed && <CoinFallback />}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { shouldAnimate, useReducedMotion } from '../../../lib/motion'
import type { FromWorker, ToWorker } from './coreProtocol'
import { CoreFallback } from './CoreFallback'

/**
 * The decorative "Market Intelligence Core". Abstract only: not driven by prices, not a live feed, not a prediction.
 * Animates only while Overview is active, the tab is visible, the canvas is on screen and motion is allowed.
 */
export default function MarketCore({ active }: { active: boolean }) {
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
    el.className = 'block h-full w-full'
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
      else setReady(true)
    }
    worker.onerror = () => { el.remove(); setFailed(true) }
    const size = () => { const b = box.getBoundingClientRect(); return { width: b.width, height: b.height, dpr: window.devicePixelRatio || 1 } }
    const off = el.transferControlToOffscreen()
    send({ type: 'init', canvas: off, ...size() }, [off])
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

  return (
    <div ref={wrap} className="pointer-events-none absolute inset-0" aria-hidden="true">
      {failed && <CoreFallback />}
    </div>
  )
}

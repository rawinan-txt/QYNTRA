/**
 * Motion system helpers (CSS utilities live in index.css: .gq-page, .gq-reveal, .gq-wipe, .gq-draw, .gq-pop,
 * .gq-interactive, .gq-collapse). Motion communicates navigation, loading, completion, selection and expansion;
 * it never interpolates financial values and never runs when the user prefers reduced motion.
 */
import { useEffect, useState, type CSSProperties } from 'react'

/** Durations in ms, mirroring the --dur-* CSS tokens. */
export const MOTION = { press: 150, panel: 240, page: 280, reveal: 320, data: 220 } as const

/** Max items that get a staggered entrance; later items appear with the last delay (keeps long lists snappy). */
export const STAGGER_CAP = 8

/** Inline style for `.gq-reveal` staggering: sets the --i custom property, capped. */
export function stagger(i: number): CSSProperties {
  const n = Number.isFinite(i) && i > 0 ? Math.min(Math.floor(i), STAGGER_CAP) : 0
  return { ['--i' as string]: n } as CSSProperties
}

const RM_QUERY = '(prefers-reduced-motion: reduce)'

/** Current reduced-motion preference (false outside a browser). */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(RM_QUERY).matches
}

/** React hook tracking prefers-reduced-motion. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(RM_QUERY)
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

/** Whether a continuous (ambient) animation may run right now. All conditions must hold. */
export function shouldAnimate(s: { active: boolean; visible: boolean; onScreen: boolean; reducedMotion: boolean }): boolean {
  return s.active && s.visible && s.onScreen && !s.reducedMotion
}

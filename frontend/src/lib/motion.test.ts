import { describe, expect, it } from 'vitest'
import { MOTION, STAGGER_CAP, shouldAnimate, stagger } from './motion'

describe('motion', () => {
  it('stagger caps and sanitises the index', () => {
    expect(stagger(0)).toEqual({ '--i': 0 })
    expect(stagger(3)).toEqual({ '--i': 3 })
    expect(stagger(50)).toEqual({ '--i': STAGGER_CAP })
    expect(stagger(-2)).toEqual({ '--i': 0 })
    expect(stagger(Number.NaN)).toEqual({ '--i': 0 })
    expect(stagger(2.7)).toEqual({ '--i': 2 })
  })
  it('durations stay inside the documented ranges', () => {
    expect(MOTION.press).toBeGreaterThanOrEqual(120); expect(MOTION.press).toBeLessThanOrEqual(180)
    expect(MOTION.panel).toBeGreaterThanOrEqual(200); expect(MOTION.panel).toBeLessThanOrEqual(280)
    expect(MOTION.page).toBeGreaterThanOrEqual(220); expect(MOTION.page).toBeLessThanOrEqual(350)
    expect(MOTION.reveal).toBeGreaterThanOrEqual(250); expect(MOTION.reveal).toBeLessThanOrEqual(400)
    expect(MOTION.data).toBeGreaterThanOrEqual(150); expect(MOTION.data).toBeLessThanOrEqual(300)
  })
  it('ambient animation runs only when active, visible, on screen and motion is allowed', () => {
    const base = { active: true, visible: true, onScreen: true, reducedMotion: false }
    expect(shouldAnimate(base)).toBe(true)
    expect(shouldAnimate({ ...base, active: false })).toBe(false)
    expect(shouldAnimate({ ...base, visible: false })).toBe(false)
    expect(shouldAnimate({ ...base, onScreen: false })).toBe(false)
    expect(shouldAnimate({ ...base, reducedMotion: true })).toBe(false)
  })
})

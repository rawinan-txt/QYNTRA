import { describe, expect, it } from 'vitest'
import { visibleErrors, withTouched } from './formTouch'
import { SESSION_DEFAULTS, validateSession } from './paperSessionForm'

describe('visibleErrors', () => {
  const errors = { start: 'Choose a UTC start date', balance: 'bad' }
  it('shows nothing on a pristine form', () => {
    expect(visibleErrors(errors, new Set(), false)).toEqual({})
  })
  it('shows only touched fields before submit', () => {
    expect(visibleErrors(errors, new Set(['balance']), false)).toEqual({ balance: 'bad' })
  })
  it('shows everything after a submit attempt', () => {
    expect(visibleErrors(errors, new Set(), true)).toEqual(errors)
  })
  it('withTouched is immutable and idempotent', () => {
    const a = new Set<string>()
    const b = withTouched(a, 'x')
    expect(a.size).toBe(0)
    expect(withTouched(b, 'x')).toBe(b)
  })
  it('the default paper form is invalid (no start date) yet shows no error until touched', () => {
    const e = validateSession(SESSION_DEFAULTS)
    expect(e.start).toBeDefined()
    expect(visibleErrors(e, new Set(), false)).toEqual({})
    expect(visibleErrors(e, new Set(['start']), false).start).toBe('Choose a UTC start date')
  })
})

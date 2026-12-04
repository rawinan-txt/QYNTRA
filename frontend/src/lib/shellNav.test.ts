import { describe, expect, it } from 'vitest'
import { hashFor, initialShellState, isHidden, isMounted, loadCollapsed, saveCollapsed, shellReducer, SIDEBAR_KEY, workspaceFromHash } from './shellNav'


describe('shell mounting rules', () => {
  it('never mounts terminal and paper together', () => {
    let s = initialShellState('overview')
    s = shellReducer(s, { type: 'navigate', to: 'terminal' })
    expect(isMounted(s, 'terminal')).toBe(true)
    s = shellReducer(s, { type: 'navigate', to: 'paper' })
    expect(isMounted(s, 'paper')).toBe(true)
    expect(isMounted(s, 'terminal')).toBe(false)
    s = shellReducer(s, { type: 'navigate', to: 'terminal' })
    expect(isMounted(s, 'paper')).toBe(false)
    expect(isMounted(s, 'terminal')).toBe(true)
  })
  it('unmounts paper when leaving it, keeps the session id', () => {
    let s = shellReducer(initialShellState(), { type: 'navigate', to: 'paper' })
    s = shellReducer(s, { type: 'paper-session', id: 's1' })
    s = shellReducer(s, { type: 'navigate', to: 'overview' })
    expect(isMounted(s, 'paper')).toBe(false)
    expect(s.paperSessionId).toBe('s1')
  })
  it('keeps research/library/overview mounted but hidden once opened', () => {
    let s = shellReducer(initialShellState(), { type: 'navigate', to: 'research' })
    s = shellReducer(s, { type: 'navigate', to: 'library' })
    expect(isHidden(s, 'research')).toBe(true)
    expect(isHidden(s, 'overview')).toBe(true)
    expect(isHidden(s, 'library')).toBe(false)
    expect(isMounted(s, 'terminal')).toBe(false)
  })
})

describe('intents', () => {
  it('stores the intent for the target and clears it once handled', () => {
    let s = shellReducer(initialShellState(), { type: 'navigate', to: 'research', intent: { type: 'open-research-result', id: 'r1' } })
    expect(s.intents.research).toEqual({ type: 'open-research-result', id: 'r1' })
    s = shellReducer(s, { type: 'intent-handled', id: 'research' })
    expect(s.intents.research).toBeUndefined()
  })
  it('new-paper-session forgets the remembered session', () => {
    let s = shellReducer(initialShellState(), { type: 'paper-session', id: 'x' })
    s = shellReducer(s, { type: 'navigate', to: 'paper', intent: { type: 'new-paper-session' } })
    expect(s.paperSessionId).toBeNull()
  })
})

describe('persistence and hash', () => {
  it('round-trips the collapsed flag and tolerates broken storage', () => {
    const mem = new Map<string, string>()
    const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }
    expect(loadCollapsed(st)).toBe(false)
    saveCollapsed(st, true)
    expect(mem.get(SIDEBAR_KEY)).toBe('1')
    expect(loadCollapsed(st)).toBe(true)
    const broken = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
    expect(loadCollapsed(broken)).toBe(false)
    expect(() => saveCollapsed(broken, true)).not.toThrow()
    expect(loadCollapsed(null)).toBe(false)
  })
  it('parses workspace hashes', () => {
    expect(workspaceFromHash('#/paper')).toBe('paper')
    expect(workspaceFromHash('#library')).toBe('library')
    expect(workspaceFromHash('#/nope')).toBeNull()
    expect(workspaceFromHash('')).toBeNull()
    expect(hashFor('research')).toBe('#/research')
  })
})

import { describe, expect, it } from 'vitest'
import { nextTabIndex } from './shellFocus'

describe('nextTabIndex', () => {
  const all = [true, true, true]
  it('moves and wraps', () => {
    expect(nextTabIndex('ArrowRight', 0, all)).toBe(1)
    expect(nextTabIndex('ArrowRight', 2, all)).toBe(0)
    expect(nextTabIndex('ArrowLeft', 0, all)).toBe(2)
  })
  it('skips disabled items', () => {
    expect(nextTabIndex('ArrowRight', 0, [true, false, true])).toBe(2)
    expect(nextTabIndex('Home', 2, [false, true, true])).toBe(1)
    expect(nextTabIndex('End', 0, [true, true, false])).toBe(1)
  })
  it('ignores other keys and empty sets', () => {
    expect(nextTabIndex('a', 0, all)).toBeNull()
    expect(nextTabIndex('ArrowRight', 0, [false, false])).toBeNull()
  })
})

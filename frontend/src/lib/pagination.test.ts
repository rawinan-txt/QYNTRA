import { describe, expect, it } from 'vitest'
import { paginate } from './pagination'

describe('paginate', () => {
  const rows = Array.from({ length: 23 }, (_, i) => i)
  it('slices the first and last page', () => {
    expect(paginate(rows, 0, 10)).toMatchObject({ pages: 3, page: 0, from: 1, to: 10 })
    const last = paginate(rows, 2, 10)
    expect(last.rows).toEqual([20, 21, 22])
    expect(last).toMatchObject({ from: 21, to: 23 })
  })
  it('clamps out-of-range pages and handles empty input', () => {
    expect(paginate(rows, 99, 10).page).toBe(2)
    expect(paginate(rows, -3, 10).page).toBe(0)
    expect(paginate([], 0, 10)).toEqual({ rows: [], page: 0, pages: 1, from: 0, to: 0 })
  })
})

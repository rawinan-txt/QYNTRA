import { describe, expect, it } from 'vitest'
import type { Candle } from '../api/types'
import { toChartData } from './chartData'

// Test fixture: hand-written candles, not market data.
const fixture: Candle[] = [
  { t: 1000, o: 1, h: 3, l: 0.5, c: 2, v: 10 },
  { t: 4600, o: 2, h: 4, l: 1.5, c: 3, v: 20 },
]

describe('toChartData', () => {
  it('maps fields and passes epoch seconds through unchanged', () => {
    expect(toChartData(fixture)).toEqual([
      { time: 1000, open: 1, high: 3, low: 0.5, close: 2 },
      { time: 4600, open: 2, high: 4, low: 1.5, close: 3 },
    ])
  })
  it('handles empty input', () => {
    expect(toChartData([])).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import { GLOSSARY, glossaryFor, normalizeTerm } from './glossary'
import { tooltipPosition } from './tooltipPosition'
import { stabilityRows, comparisonRows } from './researchFormat'

describe('glossary', () => {
  it('normalises labels', () => {
    expect(normalizeTerm('  Sharpe   Ratio ')).toBe('sharpe ratio')
  })
  it.each([
    'Sharpe ratio', 'Max drawdown', 'Profit factor', 'Win rate', 'Exposure', 'WF efficiency', 'Margin level',
    'Free margin', 'Neighbour stability', 'Rank correlation (train vs validation)', 'CAGR', 'Used margin',
  ])('explains %s', (label) => {
    expect(glossaryFor(label)?.length).toBeGreaterThan(30)
  })
  it('returns undefined for unknown labels', () => {
    expect(glossaryFor('Candles replayed')).toBeUndefined()
  })
  it('has no advice or prediction language', () => {
    for (const t of Object.values(GLOSSARY)) expect(t).not.toMatch(/\b(buy now|will profit|guarantee)/i)
  })
  it('covers every stability indicator and the comparison metrics that need explaining', () => {
    const st = stabilityRows({
      stability: { n_trials: 1, spearman_train_validation: 0.1, neighbor_stability: 0.5, pct_profitable_train: 1, pct_profitable_validation: 1, selected_train_rank: 1 },
      degradation: { sharpe_retention_test: 0.5 },
    } as never)
    for (const r of st) expect(glossaryFor(r.label), r.label).toBeDefined()
    const cmp = comparisonRows({ bars: 1 } as never, { bars: 1 } as never, null)
    for (const key of ['sharpe', 'dd', 'win', 'pf']) {
      const row = cmp.find((r) => r.key === key)!
      expect(glossaryFor(row.label), row.label).toBeDefined()
    }
  })
})

describe('tooltipPosition', () => {
  const vp = { width: 390, height: 800 }
  it('clamps to the right edge', () => {
    const p = tooltipPosition({ left: 380, top: 100, bottom: 120 }, vp)
    expect(p.left).toBe(390 - 256 - 8)
    expect(p.top).toBe(124)
  })
  it('clamps to the left edge', () => {
    expect(tooltipPosition({ left: -20, top: 100, bottom: 120 }, vp).left).toBe(8)
  })
  it('flips above near the bottom', () => {
    const p = tooltipPosition({ left: 10, top: 700, bottom: 720 }, vp)
    expect(p.top).toBeUndefined()
    expect(p.bottom).toBe(800 - 700 + 4)
  })
})

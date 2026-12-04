import type { OptimizeResult, ResearchResult, WalkForwardResult, Window } from '../api/types'
import { formatRatio, formatSignedPct } from './backtestFormat'
import { formatParams } from './researchFormat'

/**
 * Plain-language reading of a completed research result, shown before the detail tables.
 * Every sentence is derived from numbers already in the result; wording is deliberately cautious and never
 * calls a configuration "profitable" or "reliable".
 */
export type Severity = 'info' | 'warn' | 'danger'

export interface Conclusion {
  key: string
  severity: Severity
  title: string
  text: string
}

const finite = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v)

/** A regime difference worth flagging: opposite sign, or a gap of at least this many percentage points. */
export const REGIME_GAP_PP = 15

/** Gold moved very differently between two windows, so a strategy result may reflect the market regime. */
export function regimeNote(a: Window | null | undefined, b: Window | null | undefined, aLabel: string, bLabel: string): Conclusion | null {
  const x = a?.underlying_change_pct
  const y = b?.underlying_change_pct
  if (!finite(x) || !finite(y)) return null
  const opposite = x !== 0 && y !== 0 && Math.sign(x) !== Math.sign(y)
  if (!opposite && Math.abs(x - y) < REGIME_GAP_PP) return null
  return {
    key: 'regime',
    severity: 'warn',
    title: 'Different market regimes',
    text: `Gold moved ${formatSignedPct(x)} in ${aLabel} and ${formatSignedPct(y)} in ${bLabel}. When the market behaves differently between segments, the result may reflect the regime more than the strategy.`,
  }
}

function optimizeConclusions(r: OptimizeResult): Conclusion[] {
  const out: Conclusion[] = []
  if (!r.selected) {
    out.push({
      key: 'no-selection',
      severity: 'warn',
      title: 'No configuration was selected',
      text: 'No finalist passed the validation eligibility rules (enough trades, not stopped out, defined score), so the test segment was not evaluated. Try a wider grid, a lower minimum trade count or another period.',
    })
  } else {
    const test = r.comparison.test
    const train = r.comparison.train
    if (!test) {
      out.push({
        key: 'test-missing',
        severity: 'warn',
        title: 'Test segment not available',
        text: `Selected ${formatParams(r.selected.params)}, but the untouched test segment has no result, so there is no out-of-sample reading.`,
      })
    } else {
      const retention = r.degradation.sharpe_retention_test
      const worse = (finite(test.total_return_pct) && test.total_return_pct < 0) || (finite(retention) && retention < 0.5)
      const detail = `Test Sharpe ${formatRatio(test.sharpe_ratio)} vs ${formatRatio(train.sharpe_ratio)} in train${
        finite(retention) ? ` (retention ${retention.toFixed(2)})` : ''
      }; test return ${formatSignedPct(test.total_return_pct)}.`
      out.push(
        worse
          ? {
              key: 'test-vs-train',
              severity: 'danger',
              title: 'The choice did not hold up out of sample',
              text: `${detail} Performance dropped on data that was not used to select the parameters, which is a typical sign of overfitting.`,
            }
          : {
              key: 'test-vs-train',
              severity: 'info',
              title: 'Test result compared with train',
              text: `${detail} This is one observation on a single test segment; it does not show that the choice will persist.`,
            },
      )
    }
    const regime = regimeNote(r.split.train, r.split.test, 'train', 'test')
    if (regime) out.push(regime)
  }

  const sp = r.stability.spearman_train_validation
  if (finite(sp) && sp < 0.2) {
    out.push({
      key: 'rank-correlation',
      severity: 'warn',
      title: 'Train ranking did not carry over',
      text: `Rank correlation between train and validation scores is ${sp.toFixed(2)}. Near zero or negative means the best in-sample sets were not better on unseen data.`,
    })
  }
  const nb = r.stability.neighbor_stability
  if (finite(nb) && nb < 0.5) {
    out.push({
      key: 'neighbour',
      severity: 'warn',
      title: 'Selection looks like an isolated spike',
      text: `Neighbour stability is ${nb.toFixed(2)}: nearby parameter values scored quite differently, which is typically fragile.`,
    })
  }
  if (r.stability.n_trials > 100) {
    out.push({
      key: 'trials',
      severity: 'info',
      title: 'Many trials were evaluated',
      text: `${r.stability.n_trials} parameter sets were tried. The best of many trials is biased upward, so a good score is more likely to be luck.`,
    })
  }
  // The backend already adds a holdout-reuse warning; only add ours when it did not.
  const backendMentionsReuse = r.warnings.some((w) => /holdout|reuse|test segment/i.test(w))
  if (r.holdout_reuse_count > 0 && !backendMentionsReuse) {
    out.push({
      key: 'holdout-reuse',
      severity: 'warn',
      title: 'Test segment has been looked at before',
      text: `The same data has been used for ${r.holdout_reuse_count} earlier experiment(s). Every repeat look makes the test result less honest.`,
    })
  }
  return out
}

function walkForwardConclusions(r: WalkForwardResult): Conclusion[] {
  const out: Conclusion[] = []
  const a = r.aggregate
  const m = r.oos.metrics
  const eff = a.walk_forward_efficiency
  if (finite(eff)) {
    out.push({
      key: 'efficiency',
      severity: eff < 0.5 ? 'danger' : 'info',
      title: eff < 0.5 ? 'Train results did not carry over' : 'Walk-forward efficiency',
      text: `Efficiency is ${eff.toFixed(2)} (out-of-sample annual return divided by the mean train annual return). ${
        eff < 0.5 ? 'Far below 1 suggests overfitting to each training window.' : 'Near or above 1 suggests train results carried over in this sample, which does not guarantee they will again.'
      }`,
    })
  } else {
    out.push({
      key: 'efficiency',
      severity: 'info',
      title: 'Walk-forward efficiency undefined',
      text: 'The mean train return was not positive or not available, so the ratio is not defined.',
    })
  }
  out.push({
    key: 'oos',
    severity: (finite(m.total_return_pct) && m.total_return_pct < 0) || (finite(m.sharpe_ratio) && m.sharpe_ratio < 0) ? 'danger' : 'info',
    title: 'Stitched out-of-sample result',
    text: `Out-of-sample return ${formatSignedPct(m.total_return_pct)}, Sharpe ${formatRatio(m.sharpe_ratio)}, max drawdown ${formatSignedPct(m.max_drawdown_pct)}; ${a.profitable_folds} of ${a.total_folds} test windows ended positive.`,
  })
  if (a.total_folds > 0 && a.profitable_folds * 2 < a.total_folds) {
    out.push({
      key: 'folds',
      severity: 'warn',
      title: 'Fewer than half of the test windows were positive',
      text: `${a.profitable_folds} of ${a.total_folds} folds ended with a positive return.`,
    })
  }
  if (a.total_folds > 1 && a.distinct_param_sets >= a.total_folds) {
    out.push({
      key: 'unstable',
      severity: 'warn',
      title: 'The selected parameters changed in every fold',
      text: `${a.distinct_param_sets} different parameter sets were chosen across ${a.total_folds} folds, so there is no stable choice.`,
    })
  }
  const regime = regimeNote(r.region, r.holdout, 'the walk-forward region', 'the excluded holdout')
  if (regime) out.push(regime)
  return out
}

export function buildConclusions(result: ResearchResult): Conclusion[] {
  return result.kind === 'optimize' ? optimizeConclusions(result) : walkForwardConclusions(result)
}


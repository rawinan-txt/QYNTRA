/**
 * Plain-language explanations of the financial and research metrics shown in the UI.
 * Display-only copy: no numbers, no advice. Keys are normalised labels (see `normalizeTerm`).
 */
export const GLOSSARY: Record<string, string> = {
  'sharpe': 'Sharpe ratio: average return per unit of volatility (annualised, risk-free rate taken as 0). Higher is better; noisy on short samples and inflated when many parameter sets were tried.',
  'sharpe ratio': 'Sharpe ratio: average return per unit of volatility (annualised, risk-free rate taken as 0). Higher is better; noisy on short samples and inflated when many parameter sets were tried.',
  'max drawdown': 'Largest peak-to-trough fall of equity during the period. It shows the worst loss a holder would have lived through, not a limit on future losses.',
  'max dd': 'Largest peak-to-trough fall of equity during the period. It shows the worst loss a holder would have lived through, not a limit on future losses.',
  'profit factor': 'Gross profit divided by gross loss. Above 1 means winners outweighed losers; a few large trades can dominate it.',
  'win rate': 'Share of closed trades that ended with a net profit. Says nothing about size: a high win rate can still lose money.',
  'exposure': 'Share of the period during which a position was open (time in market).',
  'cagr': 'Compound annual growth rate: the constant yearly return that would produce the same final equity. Unreliable over short periods.',
  'total return': 'Change in equity from the initial capital to the end of the period, in percent.',
  'annual return': 'Total return scaled to a yearly rate. Extrapolates a historical period; it is not a forecast.',
  'avg trade': 'Mean net profit or loss per closed trade, after costs.',
  'commission': 'Total commission charged over all trades (per lot, per side).',
  'capped entries': 'Entries whose size was reduced by the leverage or lot limit. The trade ran, but smaller than the strategy asked for.',
  'wf efficiency': 'Walk-forward efficiency: annualised out-of-sample return divided by the mean annualised in-sample (train) return. Near or above 1 suggests train results carried over; far below 1 suggests overfitting.',
  'walk-forward efficiency': 'Walk-forward efficiency: annualised out-of-sample return divided by the mean annualised in-sample (train) return. Near or above 1 suggests train results carried over; far below 1 suggests overfitting.',
  'profitable folds': 'Number of walk-forward test windows that ended with a positive return, out of all folds.',
  'distinct param sets': 'How many different parameter sets were selected across folds. Fewer means a more stable choice from window to window.',
  'oos': 'Out-of-sample: data that was not used to choose the parameters.',
  'oos return': 'Return on the stitched out-of-sample (test) windows only: data not used to choose parameters.',
  'oos sharpe': 'Sharpe ratio on the stitched out-of-sample (test) windows only.',
  'oos max dd': 'Max drawdown on the stitched out-of-sample (test) windows only.',
  'trials evaluated': 'Number of valid parameter sets tried. The best of many trials is biased upward, so more trials raises the chance that a good score is luck.',
  'rank correlation (train vs validation)': 'Spearman rank correlation between the in-sample and validation scores of all candidates (-1 to 1). Near 0 or negative means the train ranking does not carry over to unseen data.',
  'spearman': 'Spearman rank correlation between two rankings (-1 to 1). Near 0 means no relationship.',
  'neighbour stability': 'How similar the score of the selected parameters is to the scores of their neighbours in the grid (0 to 1). Near 1 is a plateau; well below 1 is an isolated spike, which is typically fragile.',
  'neighbor stability': 'How similar the score of the selected parameters is to the scores of their neighbours in the grid (0 to 1). Near 1 is a plateau; well below 1 is an isolated spike, which is typically fragile.',
  'sharpe retention (test / train)': 'Out-of-sample Sharpe divided by in-sample Sharpe. Shows how much of the train result survived on unseen data; undefined when the train Sharpe is not positive.',
  'profitable candidates (train)': 'Share of all evaluated parameter sets with a positive total return in-sample. A high share is normal and does not imply the selected set will hold up.',
  'profitable candidates (validation)': 'Share of all evaluated parameter sets with a positive total return on the validation segment.',
  'selected train rank': 'Position of the chosen parameters in the in-sample ranking (1 = best). The choice also had to hold up on validation.',
  'gold buy & hold (benchmark)': 'Change in the gold price over the same window, as a simple do-nothing benchmark.',
  'in-sample (train)': 'Data used to rank parameter sets. Results here are optimistic by construction.',
  'validation': 'Data used to choose among the best in-sample finalists.',
  'out-of-sample (test)': 'Untouched data evaluated once with the frozen choice. Repeated looks make it less honest.',
  'balance': 'Account cash after closed trades, excluding open (floating) profit or loss.',
  'equity': 'Balance plus floating profit or loss of open positions.',
  'floating p&l': 'Unrealised profit or loss of open positions at the latest revealed candle.',
  'realized p&l': 'Profit or loss locked in by closed trades.',
  'used margin': 'Funds reserved to keep open positions (position value divided by leverage).',
  'free margin': 'Equity minus used margin: what is left to open new positions or absorb losses.',
  'margin level': 'Equity divided by used margin, in percent. When it falls to the stop-out level, positions are closed automatically in this simulation.',
  'net profit': 'Total profit after spread, slippage and commission.',
  'total costs': 'Spread, slippage and commission paid in total.',
  'drawdown': 'Fall of equity from its previous peak.',
  'stopped out': 'The simulated account lost too much and its positions were force-closed.',
}

export function normalizeTerm(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function glossaryFor(label: string): string | undefined {
  return GLOSSARY[normalizeTerm(label)]
}

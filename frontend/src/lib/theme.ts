/**
 * Design tokens for code that cannot read CSS variables directly (canvas charts). Values mirror index.css @theme.
 * Owned by the Lead. Financial semantics: profit/up = green, loss/down = red, everywhere.
 */
export const THEME = {
  bg: '#080D16',
  surface: '#141B28',
  surface2: '#1B2433',
  line: '#293241',
  lineStrong: '#3A475C',
  text: '#E9EEF5',
  muted: '#9AA6B8',
  faint: '#8E9AAD',
  /** Champagne gold: brand, selection and primary interaction. Never used for chart data. */
  primary: '#D8B56A',
  primaryStrong: '#D8B56A',
  /** Neutral information and non-P&L chart lines (equity, entry level, train series). */
  info: '#7DA9D8',
  up: '#22C55E',
  /** Candle / fill red. UI loss text uses the CSS token --color-down (#F25B5B) for contrast. */
  down: '#EF4444',
  warn: '#F59E0B',
  cyan: '#38D9E6',
  violet: '#A78BFA',
  /** Categorical series for comparisons (train / validation / test, balance / equity). Distinct from up/down. */
  series: ['#7DA9D8', '#A78BFA', '#F59E0B', '#38D9E6'] as const,
} as const

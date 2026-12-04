/**
 * Design tokens for code that cannot read CSS variables directly (canvas charts). Values mirror index.css @theme.
 * Owned by the Lead. Financial semantics: profit/up = green, loss/down = red, everywhere.
 */
export const THEME = {
  bg: '#070D18',
  surface: '#101B2D',
  surface2: '#14223A',
  line: '#1F2E47',
  lineStrong: '#2C3E5E',
  text: '#EDF4FF',
  muted: '#94A3B8',
  faint: '#8A9BB4',
  primary: '#4F8CFF',
  primaryStrong: '#2F6FEB',
  up: '#22C55E',
  /** Candle / fill red. UI loss text uses the CSS token --color-down (#F25B5B) for contrast. */
  down: '#EF4444',
  warn: '#F59E0B',
  cyan: '#38D9E6',
  violet: '#A78BFA',
  /** Categorical series for comparisons (train / validation / test, balance / equity). Distinct from up/down. */
  series: ['#4F8CFF', '#A78BFA', '#F59E0B', '#38D9E6'] as const,
} as const

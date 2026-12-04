/**
 * Design tokens for code that cannot read CSS variables directly (canvas charts). Values mirror index.css @theme.
 * Owned by the Lead. Financial semantics: profit/up = green, loss/down = red, everywhere.
 */
export const THEME = {
  bg: '#0B1120',
  surface: '#151E30',
  surface2: '#1B2638',
  line: '#26324A',
  lineStrong: '#334360',
  text: '#E8EEF8',
  muted: '#94A3B8',
  faint: '#8391A7',
  primary: '#3B82F6',
  primaryStrong: '#2563EB',
  up: '#22C55E',
  down: '#EF4444',
  warn: '#F59E0B',
  /** Categorical series for comparisons (train / validation / test, balance / equity). Distinct from up/down. */
  series: ['#3B82F6', '#A78BFA', '#F59E0B', '#2DD4BF'] as const,
} as const

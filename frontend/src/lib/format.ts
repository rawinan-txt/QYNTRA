import type { Candle } from '../api/types'

const pad = (n: number) => String(n).padStart(2, '0')

/** Epoch seconds -> "2026-12-02 14:00 UTC". */
export function formatUtc(epochSec: number): string {
  const d = new Date(epochSec * 1000)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`
}

/** ISO string (…Z) -> "2026-12-02 14:00 UTC"; returns the input if unparseable. */
export function formatIsoUtc(iso: string): string {
  const ms = Date.parse(iso)
  return Number.isNaN(ms) ? iso : formatUtc(Math.floor(ms / 1000))
}

/** ISO string -> "2026-12-02". */
export function formatIsoDate(iso: string): string {
  const ms = Date.parse(iso)
  return Number.isNaN(ms) ? iso : formatUtc(Math.floor(ms / 1000)).slice(0, 10)
}

export function formatPrice(value: number, digits = 2): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

/** Signed value, e.g. "+12.30" / "-4.00". */
export function formatSigned(value: number, digits = 2): string {
  const s = formatPrice(Math.abs(value), digits)
  if (value > 0) return `+${s}`
  if (value < 0) return `-${s}`
  return s
}

/** Signed percent, e.g. "+0.29%". */
export function formatPercent(value: number, digits = 2): string {
  return `${formatSigned(value, digits)}%`
}

export function formatInt(n: number): string {
  return n.toLocaleString('en-US')
}

export interface Change {
  abs: number
  pct: number
}

/** Change of close vs open of a candle. */
export function candleChange(c: Pick<Candle, 'o' | 'c'>): Change {
  const abs = c.c - c.o
  return { abs, pct: c.o !== 0 ? (abs / c.o) * 100 : 0 }
}

/** Change of the latest close vs previous close; null when fewer than 2 candles. */
export function lastChange(candles: readonly Candle[]): Change | null {
  const last = candles[candles.length - 1]
  const prev = candles[candles.length - 2]
  if (!last || !prev || prev.c === 0) return null
  const abs = last.c - prev.c
  return { abs, pct: (abs / prev.c) * 100 }
}

export type Direction = 'up' | 'down' | 'flat'
export function direction(v: number): Direction {
  return v > 0 ? 'up' : v < 0 ? 'down' : 'flat'
}

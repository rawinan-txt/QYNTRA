import type { Candle } from '../../api/types'
import { direction, formatPercent, formatPrice, formatSigned, lastChange } from '../../lib/format'

const TONE = { up: 'text-up', down: 'text-down', flat: 'text-muted' } as const

/**
 * `candles` is passed only by the Terminal (it owns the last-price readout). Other workspaces pass `context`
 * instead: a neutral label saying the app shows historical data, never a live price.
 */
export function Header({ candles, context }: { candles?: readonly Candle[]; context?: string }) {
  const last = candles?.[candles.length - 1]
  const ch = candles ? lastChange(candles) : null
  const tone = ch ? TONE[direction(ch.abs)] : 'text-muted'
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-3 sm:gap-5 sm:px-4">
      <div className="flex items-baseline gap-2">
        <span className="text-sm font-semibold tracking-wide text-gold">GoldQuant Lab</span>
        <span className="hidden text-[10px] uppercase tracking-widest text-faint sm:inline">Research</span>
      </div>
      <div className="h-5 w-px bg-line" />
      <div className="flex items-baseline gap-2">
        <span className="text-sm font-medium">XAU/USD</span>
        <span className="hidden text-xs text-muted md:inline">Gold Spot / U.S. Dollar</span>
      </div>
      <div className="ml-auto flex items-baseline gap-2 sm:gap-3">
        {last ? (
          <>
            <span className="num text-base font-medium sm:text-lg">{formatPrice(last.c)}</span>
            {ch && (
              <span className={`num text-xs ${tone}`}>
                {formatSigned(ch.abs)} <span className="hidden sm:inline">({formatPercent(ch.pct)})</span>
              </span>
            )}
          </>
        ) : candles ? (
          <span className="num text-muted" aria-label="Price loading">--</span>
        ) : (
          <span className="text-[11px] uppercase tracking-wider text-muted">{context ?? 'Historical data'}</span>
        )}
      </div>
    </header>
  )
}

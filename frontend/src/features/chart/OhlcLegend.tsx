import type { Candle, Timeframe } from '../../api/types'
import { candleChange, direction, formatPercent, formatPrice, formatSigned, formatUtc } from '../../lib/format'

const TONE = { up: 'text-up', down: 'text-down', flat: 'text-muted' } as const

export function OhlcLegend({ candle, live, timeframe }: { candle: Candle; live: boolean; timeframe: Timeframe }) {
  const ch = candleChange(candle)
  const tone = TONE[direction(ch.abs)]
  const cell = (label: string, v: number) => (
    <span className="whitespace-nowrap">
      <span className="font-medium text-muted">{label}</span> <span className={`num font-medium ${tone}`}>{formatPrice(v)}</span>
    </span>
  )
  return (
    <div
      role="group"
      aria-label="Candle values"
      className="pointer-events-none absolute left-2 top-2 z-10 max-w-[calc(100%-1rem)] rounded-md border border-line-strong bg-bg/90 px-3 py-2 text-xs leading-5 shadow-card sm:text-[13px]"
    >
      <div className="flex flex-wrap items-baseline gap-x-2.5">
        <span className="font-semibold text-text">XAU/USD</span>
        <span className="num rounded bg-surface-2 px-1.5 text-[11px] text-muted">{timeframe}</span>
        <span className="num text-muted">{formatUtc(candle.t)}</span>
        <span className="text-[10px] uppercase tracking-wider text-faint">{live ? 'Latest candle · historical' : 'Historical'}</span>
      </div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-4">
        {cell('O', candle.o)}
        {cell('H', candle.h)}
        {cell('L', candle.l)}
        {cell('C', candle.c)}
        <span className={`num whitespace-nowrap font-medium ${tone}`}>
          {formatSigned(ch.abs)} ({formatPercent(ch.pct)})
        </span>
      </div>
    </div>
  )
}

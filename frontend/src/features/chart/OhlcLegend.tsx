import type { Candle, Timeframe } from '../../api/types'
import { candleChange, direction, formatPercent, formatPrice, formatSigned, formatUtc } from '../../lib/format'

const TONE = { up: 'text-up', down: 'text-down', flat: 'text-muted' } as const

export function OhlcLegend({ candle, live, timeframe }: { candle: Candle; live: boolean; timeframe: Timeframe }) {
  const ch = candleChange(candle)
  const tone = TONE[direction(ch.abs)]
  const cell = (label: string, v: number) => (
    <span className="whitespace-nowrap">
      <span className="text-faint">{label}</span> <span className={`num ${tone}`}>{formatPrice(v)}</span>
    </span>
  )
  return (
    <div className="pointer-events-none absolute left-2 top-2 z-10 max-w-[calc(100%-1rem)] rounded border border-line bg-surface/85 px-2.5 py-1.5 text-[11px] leading-5 backdrop-blur-sm sm:text-xs">
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="font-medium text-text">XAU/USD</span>
        <span className="text-faint">{timeframe}</span>
        <span className="num text-muted">{formatUtc(candle.t)}</span>
        {live && <span className="text-[10px] uppercase tracking-wider text-faint">latest</span>}
      </div>
      <div className="flex flex-wrap items-center gap-x-3">
        {cell('O', candle.o)}
        {cell('H', candle.h)}
        {cell('L', candle.l)}
        {cell('C', candle.c)}
        <span className={`num whitespace-nowrap ${tone}`}>
          {formatSigned(ch.abs)} ({formatPercent(ch.pct)})
        </span>
      </div>
    </div>
  )
}

import type { DatasetInfo, OhlcResponse, Timeframe } from '../../api/types'
import { formatInt, formatIsoDate, formatIsoUtc, formatUtc } from '../../lib/format'

interface Props {
  ohlc: OhlcResponse | null
  dataset: DatasetInfo | null
  timeframe: Timeframe
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="whitespace-nowrap">
      <span className="text-faint">{label}</span> <span className="num text-muted">{children}</span>
    </span>
  )
}

export function StatusBar({ ohlc, dataset, timeframe }: Props) {
  const cov = dataset?.timeframes[timeframe]
  const first = ohlc?.candles[0]
  const last = ohlc?.candles[ohlc.candles.length - 1]
  const provider = ohlc?.source.provider ?? dataset?.source.provider
  const retrieved = ohlc?.source.retrieved_at ?? dataset?.retrieved_at
  const side = (ohlc?.price_side ?? dataset?.price_side ?? 'bid').toUpperCase()
  const tz = ohlc?.timezone ?? dataset?.timezone ?? 'UTC'
  const v = dataset?.validation

  return (
    <footer className="shrink-0 border-t border-line bg-surface px-3 py-1.5 text-[11px] leading-5 sm:px-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
        {provider && <Item label="Source">{provider}</Item>}
        <Item label="Prices">
          {side} · {tz}
        </Item>
        {retrieved && <Item label="Retrieved">{formatIsoUtc(retrieved)}</Item>}
        {(cov || first) && (
          <Item label={`${timeframe} coverage`}>
            {cov ? formatIsoDate(cov.first) : formatUtc(first!.t).slice(0, 10)}
            {' → '}
            {cov ? formatIsoDate(cov.last) : formatUtc(last!.t).slice(0, 10)}
          </Item>
        )}
        {ohlc && (
          <Item label="Candles">
            {formatInt(ohlc.count)}
            {cov && cov.count !== ohlc.count ? ` of ${formatInt(cov.count)}` : ''}
            {ohlc.truncated ? ' (latest)' : ''}
          </Item>
        )}
        {v && (
          <Item label="Validation">
            {formatInt(v.rows_dropped)} of {formatInt(v.rows_raw)} rows dropped
          </Item>
        )}
      </div>
      <div className="text-faint">
        Personal, non-commercial research &amp; portfolio project. Historical data for research &amp; paper trading only. Not investment advice. No real-money trading.
      </div>
    </footer>
  )
}

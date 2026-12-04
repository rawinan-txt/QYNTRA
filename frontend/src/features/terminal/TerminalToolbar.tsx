import { useEffect } from 'react'
import { TIMEFRAMES, type Timeframe } from '../../api/types'
import type { MarkerFilter } from '../../lib/chartMarkers'

export const MARKER_FILTER_OPTIONS: readonly { id: MarkerFilter; label: string; hint: string }[] = [
  { id: 'all', label: 'All', hint: 'Show entry and exit markers' },
  { id: 'entries', label: 'Entries', hint: 'Show only entry markers (Buy / Sell)' },
  { id: 'exits', label: 'Exits', hint: 'Show only exit markers' },
  { id: 'none', label: 'None', hint: 'Hide trade markers' },
]

interface Props {
  active: boolean
  timeframe: Timeframe
  onTimeframe: (t: Timeframe) => void
  onFit: () => void
  backtestOpen: boolean
  hasResult: boolean
  onToggleBacktest: () => void
  markerFilter: MarkerFilter
  onMarkerFilter: (f: MarkerFilter) => void
  showMarkerFilter: boolean
}

const segBtn = (on: boolean) =>
  `num min-h-8 rounded-sm px-2.5 py-1 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
    on ? 'bg-primary/15 text-primary' : 'text-muted hover:text-text'
  }`

/** Terminal toolbar: timeframe segmented control, Fit, marker filter and the Backtest toggle. */
export function TerminalToolbar({
  active,
  timeframe,
  onTimeframe,
  onFit,
  backtestOpen,
  hasResult,
  onToggleBacktest,
  markerFilter,
  onMarkerFilter,
  showMarkerFilter,
}: Props) {
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      const idx = ['1', '2', '3'].indexOf(e.key)
      const tf = idx >= 0 ? TIMEFRAMES[idx] : undefined
      if (tf) onTimeframe(tf)
      else if (e.key === 'f' || e.key === 'F') onFit()
      else if (e.key === 'b' || e.key === 'B') onToggleBacktest()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, onTimeframe, onFit, onToggleBacktest])

  return (
    <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line bg-bg px-3 py-1.5 sm:px-4">
      <div role="group" aria-label="Timeframe" className="flex rounded border border-line bg-surface p-0.5">
        {TIMEFRAMES.map((tf, i) => (
          <button
            key={tf}
            type="button"
            aria-pressed={tf === timeframe}
            title={`${tf} (${i + 1})`}
            onClick={() => onTimeframe(tf)}
            className={`${segBtn(tf === timeframe)} min-w-10`}
          >
            {tf}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={onFit}
        title="Fit chart to data (F)"
        className="min-h-8 rounded border border-line bg-surface px-2.5 py-1 text-xs text-muted transition-colors hover:text-text focus-visible:outline-2 focus-visible:outline-primary"
      >
        Fit
      </button>
      <button
        type="button"
        aria-pressed={backtestOpen}
        onClick={onToggleBacktest}
        title="Backtesting panel (B)"
        className={`flex min-h-8 items-center gap-1.5 rounded border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
          backtestOpen ? 'border-primary bg-primary/15 text-primary' : 'border-line bg-surface text-text hover:border-primary/60'
        }`}
      >
        Backtest
        {hasResult && <span className="size-1.5 rounded-full bg-primary" role="img" aria-label="results available" />}
      </button>
      {showMarkerFilter && (
        <div role="group" aria-label="Trade markers" className="flex w-full items-center gap-1.5 sm:ml-auto sm:w-auto">
          <span className="text-[11px] text-faint">Markers</span>
          <div className="flex rounded border border-line bg-surface p-0.5">
            {MARKER_FILTER_OPTIONS.map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={markerFilter === o.id}
                title={o.hint}
                onClick={() => onMarkerFilter(o.id)}
                className={segBtn(markerFilter === o.id)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

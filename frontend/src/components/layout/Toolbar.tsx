import { useEffect } from 'react'
import { TIMEFRAMES, type Timeframe } from '../../api/types'

interface Props {
  timeframe: Timeframe
  onTimeframe: (t: Timeframe) => void
  onReset: () => void
}

export function Toolbar({ timeframe, onTimeframe, onReset }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      const idx = ['1', '2', '3'].indexOf(e.key)
      const tf = idx >= 0 ? TIMEFRAMES[idx] : undefined
      if (tf) onTimeframe(tf)
      else if (e.key === 'f' || e.key === 'F') onReset()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onTimeframe, onReset])

  return (
    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line bg-bg px-3 sm:px-4">
      <div role="group" aria-label="Timeframe" className="flex rounded border border-line bg-surface p-0.5">
        {TIMEFRAMES.map((tf, i) => {
          const active = tf === timeframe
          return (
            <button
              key={tf}
              type="button"
              aria-pressed={active}
              title={`${tf} (${i + 1})`}
              onClick={() => onTimeframe(tf)}
              className={`num min-w-10 rounded-sm px-2.5 py-1 text-xs transition-colors ${
                active ? 'bg-surface-2 text-gold' : 'text-muted hover:text-text'
              }`}
            >
              {tf}
            </button>
          )
        })}
      </div>
      <button
        type="button"
        onClick={onReset}
        title="Fit to recent data (F)"
        className="rounded border border-line bg-surface px-2.5 py-1 text-xs text-muted transition-colors hover:text-text"
      >
        Fit
      </button>
      <div className="ml-auto flex items-center gap-2 text-[11px] text-faint">
        <span className="num rounded border border-line px-1.5 py-0.5 text-muted">BID</span>
        <span className="num rounded border border-line px-1.5 py-0.5 text-muted">UTC</span>
      </div>
    </div>
  )
}

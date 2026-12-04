import { useEffect } from 'react'
import { TIMEFRAMES, type Timeframe } from '../../api/types'

export type Workspace = 'terminal' | 'research' | 'paper'

const WORKSPACES: readonly Workspace[] = ['terminal', 'research', 'paper']

export function WorkspaceSwitch({ workspace, onWorkspace }: { workspace: Workspace; onWorkspace: (w: Workspace) => void }) {
  return (
    <div role="group" aria-label="Workspace" className="flex rounded border border-line bg-surface p-0.5">
      {WORKSPACES.map((w) => (
        <button
          key={w}
          type="button"
          aria-pressed={workspace === w}
          onClick={() => onWorkspace(w)}
          className={`rounded-sm px-2.5 py-1 text-xs capitalize transition-colors ${
            workspace === w ? 'bg-surface-2 text-gold' : 'text-muted hover:text-text'
          }`}
        >
          {w}
        </button>
      ))}
    </div>
  )
}

/** Slim bar for workspaces that do not use the chart toolbar. */
export function WorkspaceBar({ workspace, onWorkspace, children }: { workspace: Workspace; onWorkspace: (w: Workspace) => void; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-bg px-3 py-1 sm:px-4">
      <WorkspaceSwitch workspace={workspace} onWorkspace={onWorkspace} />
      {children}
    </div>
  )
}

interface Props {
  workspace: Workspace
  onWorkspace: (w: Workspace) => void
  timeframe: Timeframe
  onTimeframe: (t: Timeframe) => void
  onReset: () => void
  backtestOpen: boolean
  hasResult: boolean
  onToggleBacktest: () => void
}

export function Toolbar({ workspace, onWorkspace, timeframe, onTimeframe, onReset, backtestOpen, hasResult, onToggleBacktest }: Props) {
  const terminal = workspace === 'terminal'
  useEffect(() => {
    if (!terminal) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      const idx = ['1', '2', '3'].indexOf(e.key)
      const tf = idx >= 0 ? TIMEFRAMES[idx] : undefined
      if (tf) onTimeframe(tf)
      else if (e.key === 'f' || e.key === 'F') onReset()
      else if (e.key === 'b' || e.key === 'B') onToggleBacktest()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [terminal, onTimeframe, onReset, onToggleBacktest])

  return (
    <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-bg px-3 py-1 sm:px-4">
      <WorkspaceSwitch workspace={workspace} onWorkspace={onWorkspace} />
      {terminal && (
        <>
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
        <button
          type="button"
          aria-pressed={backtestOpen}
          onClick={onToggleBacktest}
          title="Backtesting workspace (B)"
          className={`ml-1 flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs transition-colors ${
            backtestOpen ? 'border-gold/60 bg-gold/10 text-gold' : 'border-line bg-surface text-muted hover:text-text'
          }`}
        >
          Backtest
          {hasResult && <span className="size-1.5 rounded-full bg-gold" aria-label="results available" />}
        </button>
        </>
      )}
      <div className="ml-auto flex items-center gap-2 text-[11px] text-muted" aria-label="Price side and time zone">
        <span className="num rounded border border-line px-1.5 py-0.5 text-muted">BID</span>
        <span className="num rounded border border-line px-1.5 py-0.5 text-muted">UTC</span>
      </div>
    </div>
  )
}

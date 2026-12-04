import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { ApiError } from '../../api/client'
import type { BacktestResult, Timeframe } from '../../api/types'
import { ChartView } from '../chart/ChartView'
import { useMarketData, type CandleWindow } from '../chart/useMarketData'
import type { ResultsView } from '../../features/backtest/ResultsPanel'
import { useBacktestRun, useStrategies } from '../../features/backtest/useBacktest'
import { StatusBar } from '../../components/layout/StatusBar'
import { ChartSkeleton, ErrorPanel, InlineError, LoadingBlock } from '../../components/layout/States'
import type { WorkspaceProps } from '../../app/navigation'
import { filterMarkers, tradesToMarkers, type MarkerFilter } from '../../lib/chartMarkers'
import { TerminalToolbar } from './TerminalToolbar'
import { usePresence } from './usePresence'

// The backtest panel is only needed once opened (B), so it is split out of the initial bundle.
const ConfigPanel = lazy(() => import('../../features/backtest/ConfigPanel').then((m) => ({ default: m.ConfigPanel })))
const ResultsPanel = lazy(() => import('../../features/backtest/ResultsPanel').then((m) => ({ default: m.ResultsPanel })))

const SYMBOL = 'XAUUSD'
/** Max candles the API returns; used while a backtest is shown so markers cover its range. */
const BACKTEST_CANDLE_LIMIT = 20000

/** Phase 1/2 terminal: candlestick chart + backtest panel. Calls /ohlc, so it is unmounted while Paper is active. */
export function TerminalWorkspace({ active, intent, onIntentHandled }: WorkspaceProps) {
  const [timeframe, setTimeframe] = useState<Timeframe>('H1')
  const [resetToken, setResetToken] = useState(0)
  const [panelOpen, setPanelOpen] = useState(false)
  const [everOpened, setEverOpened] = useState(false)
  const [result, setResult] = useState<BacktestResult | null>(null)
  const [markerFilter, setMarkerFilter] = useState<MarkerFilter>('all')

  const onResult = useCallback((r: BacktestResult) => {
    setResult(r)
    setTimeframe(r.config.timeframe)
    setResetToken((n) => n + 1)
  }, [])
  const run = useBacktestRun(onResult)
  const strategies = useStrategies(everOpened)

  // The backtest overlay applies only while viewing the backtest's own timeframe.
  const backtestActive = result !== null && result.config.timeframe === timeframe
  const candleWindow = useMemo<CandleWindow | null>(
    () =>
      backtestActive && result
        ? { start: result.config.start, end: result.config.end, limit: BACKTEST_CANDLE_LIMIT }
        : null,
    [backtestActive, result],
  )

  const { state, dataset, retry } = useMarketData(SYMBOL, timeframe, candleWindow)
  const reset = useCallback(() => setResetToken((n) => n + 1), [])
  const togglePanel = useCallback(() => {
    setEverOpened(true)
    setPanelOpen((o) => !o)
  }, [])
  const ohlc = state.status === 'ready' ? state.ohlc : null
  const presence = usePresence(panelOpen)
  // Exit fade only (opacity): layout changes instantly so the chart's ResizeObserver stays in step.
  // (.gq-reveal animates the entrance; on exit it is dropped so the opacity transition can run.)
  const fade = presence.visible ? 'gq-reveal' : 'opacity-0 transition-opacity duration-200 ease-out motion-reduce:transition-none'

  const markers = useMemo(
    () => (backtestActive && result && ohlc ? filterMarkers(tradesToMarkers(result.trades, ohlc.candles), markerFilter) : []),
    [backtestActive, result, ohlc, markerFilter],
  )

  // Cross-workspace intent: open the backtest panel.
  // State is adjusted during render (React's pattern for deriving state from a prop); the shell is told afterwards.
  const wantsBacktest = intent?.type === 'open-backtest'
  if (wantsBacktest && !panelOpen) {
    setEverOpened(true)
    setPanelOpen(true)
  }
  useEffect(() => {
    if (wantsBacktest) onIntentHandled()
  }, [wantsBacktest, onIntentHandled])

  const clearResults = useCallback(() => {
    run.cancel()
    setResult(null)
  }, [run])

  let view: ResultsView = { status: 'idle' }
  if (run.state.status === 'running') view = { status: 'running' }
  else if (run.state.status === 'error') view = { status: 'error', error: run.state.error }
  else if (result) view = { status: 'ready', result }

  return (
    <div className={active ? 'flex h-full min-w-0 flex-col overflow-x-hidden' : 'hidden'}>
      <TerminalToolbar
        active={active}
        timeframe={timeframe}
        onTimeframe={setTimeframe}
        onFit={reset}
        backtestOpen={panelOpen}
        hasResult={result !== null}
        onToggleBacktest={togglePanel}
        markerFilter={markerFilter}
        onMarkerFilter={setMarkerFilter}
        showMarkerFilter={backtestActive}
      />
      <div className='flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden'>
        {presence.mounted && (
          <aside
            aria-label="Backtest configuration"
            className={`shrink-0 border-b border-line bg-surface lg:w-80 lg:overflow-y-auto lg:border-b-0 lg:border-r ${fade}`}
          >
            {strategies.state.status === 'loading' && (
              <div className="p-3"><LoadingBlock label="Loading strategies" className="h-40" /></div>
            )}
            {strategies.state.status === 'error' && (
              <div className="p-3">
                <InlineError
                  error={strategies.state.error}
                  networkHint="API unreachable. Start the backend to load strategies."
                  onRetry={strategies.retry}
                />
              </div>
            )}
            {strategies.state.status === 'ready' && (
              <Suspense fallback={<div className="p-3"><LoadingBlock label="Loading backtest form" className="h-40" /></div>}>
                <ConfigPanel
                  strategies={strategies.state.strategies}
                  running={run.state.status === 'running'}
                  error={run.state.status === 'error' ? run.state.error : null}
                  onRun={run.run}
                  onCancel={run.cancel}
                />
              </Suspense>
            )}
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
          <main
            className={`relative bg-bg ${
              presence.mounted ? 'h-[60vh] shrink-0 lg:h-auto lg:min-h-0 lg:flex-[3]' : 'min-h-80 flex-1'
            }`}
          >
            {state.status === 'loading' && <ChartSkeleton />}
            {state.status === 'error' && <ErrorPanel error={state.error} onRetry={retry} />}
            {ohlc && (ohlc.candles.length > 0 ? (
              <ChartView
                candles={ohlc.candles}
                timeframe={timeframe}
                resetToken={resetToken}
                markers={markers}
                fitAll={backtestActive}
              />
            ) : (
              <ErrorPanel
                error={new ApiError('NO_DATA', 'The dataset is empty for this timeframe.', 404)}
                onRetry={retry}
              />
            ))}
            {result && !backtestActive && (
              <div className="absolute right-2 top-2 z-10 rounded border border-line bg-surface/90 px-2.5 py-1.5 text-[11px] text-muted">
                Backtest markers are shown on {result.config.timeframe}.{' '}
                <button
                  type="button"
                  onClick={() => setTimeframe(result.config.timeframe)}
                  className="text-primary hover:underline"
                >
                  Switch to {result.config.timeframe}
                </button>
              </div>
            )}
            {backtestActive && ohlc?.truncated && (
              <div className="absolute right-2 top-2 z-10 rounded border border-line bg-surface/90 px-2.5 py-1.5 text-[11px] text-muted">
                Showing the latest {ohlc.count.toLocaleString('en-US')} candles; earlier trades have no markers.
              </div>
            )}
          </main>
          {presence.mounted && (
            <section
              aria-label="Backtest results"
              className={`shrink-0 border-t border-line bg-bg lg:min-h-0 lg:flex-[2] lg:shrink lg:overflow-y-auto ${fade}`}
            >
              <Suspense fallback={<LoadingBlock label="Loading results" className="h-32" />}>
                <ResultsPanel
                  view={view}
                  onClear={clearResults}
                  strategies={strategies.state.status === 'ready' ? strategies.state.strategies : undefined}
                />
              </Suspense>
            </section>
          )}
        </div>
      </div>
      <StatusBar ohlc={ohlc} dataset={dataset} timeframe={timeframe} />
    </div>
  )
}

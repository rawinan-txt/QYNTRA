import { useCallback, useMemo, useState } from 'react'
import { ApiError } from './api/client'
import type { BacktestResult, Timeframe } from './api/types'
import { ChartView } from './features/chart/ChartView'
import { useMarketData, type CandleWindow } from './features/chart/useMarketData'
import { ConfigPanel } from './features/backtest/ConfigPanel'
import { ResultsPanel, type ResultsView } from './features/backtest/ResultsPanel'
import { useBacktestRun, useStrategies } from './features/backtest/useBacktest'
import { Header } from './components/layout/Header'
import { StatusBar } from './components/layout/StatusBar'
import { ChartSkeleton, ErrorPanel } from './components/layout/States'
import { Toolbar, type Workspace } from './components/layout/Toolbar'
import { ResearchWorkspace } from './features/research/ResearchWorkspace'
import { tradesToMarkers } from './lib/chartMarkers'

const SYMBOL = 'XAUUSD'
/** Max candles the API returns; used while a backtest is shown so markers cover its range. */
const BACKTEST_CANDLE_LIMIT = 20000

export default function App() {
  const [timeframe, setTimeframe] = useState<Timeframe>('H1')
  const [resetToken, setResetToken] = useState(0)
  const [workspace, setWorkspace] = useState<Workspace>('terminal')
  const [researchOpened, setResearchOpened] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [everOpened, setEverOpened] = useState(false)
  const [result, setResult] = useState<BacktestResult | null>(null)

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
  const switchWorkspace = useCallback((w: Workspace) => {
    if (w === 'research') setResearchOpened(true)
    setWorkspace(w)
  }, [])
  const reset = useCallback(() => setResetToken((n) => n + 1), [])
  const togglePanel = useCallback(() => {
    setEverOpened(true)
    setPanelOpen((o) => !o)
  }, [])
  const ohlc = state.status === 'ready' ? state.ohlc : null

  const markers = useMemo(
    () => (backtestActive && result && ohlc ? tradesToMarkers(result.trades, ohlc.candles) : []),
    [backtestActive, result, ohlc],
  )

  const clearResults = useCallback(() => {
    run.cancel()
    setResult(null)
  }, [run])

  let view: ResultsView = { status: 'idle' }
  if (run.state.status === 'running') view = { status: 'running' }
  else if (run.state.status === 'error') view = { status: 'error', error: run.state.error }
  else if (result) view = { status: 'ready', result }

  return (
    <div className="flex h-full flex-col">
      <Header candles={ohlc?.candles ?? []} />
      <Toolbar
        workspace={workspace}
        onWorkspace={switchWorkspace}
        timeframe={timeframe}
        onTimeframe={setTimeframe}
        onReset={reset}
        backtestOpen={panelOpen}
        hasResult={result !== null}
        onToggleBacktest={togglePanel}
      />
      {researchOpened && (
        <div className={workspace === 'research' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
          <ResearchWorkspace active />
        </div>
      )}
      <div
        className={
          workspace === 'terminal'
            ? 'flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden'
            : 'hidden'
        }
      >
        {panelOpen && (
          <aside
            aria-label="Backtest configuration"
            className="shrink-0 border-b border-line bg-surface lg:w-80 lg:overflow-y-auto lg:border-b-0 lg:border-r"
          >
            {strategies.state.status === 'loading' && (
              <div className="skeleton m-3 h-40 rounded" role="status" aria-label="Loading strategies" />
            )}
            {strategies.state.status === 'error' && (
              <div className="p-3 text-xs">
                <div role="alert" className="rounded border border-down/50 bg-down/10 p-2 text-muted">
                  {strategies.state.error.isNetwork
                    ? 'API unreachable. Start the backend to load strategies.'
                    : strategies.state.error.message}
                  <span className="num ml-1 text-down">{strategies.state.error.code}</span>
                </div>
                <button
                  type="button"
                  onClick={strategies.retry}
                  className="mt-2 rounded border border-gold/60 px-3 py-1.5 text-gold hover:bg-gold/10"
                >
                  Retry
                </button>
              </div>
            )}
            {strategies.state.status === 'ready' && (
              <ConfigPanel
                strategies={strategies.state.strategies}
                running={run.state.status === 'running'}
                error={run.state.status === 'error' ? run.state.error : null}
                onRun={run.run}
                onCancel={run.cancel}
              />
            )}
          </aside>
        )}
        <div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-1">
          <main
            className={`relative bg-bg ${
              panelOpen ? 'h-[60vh] shrink-0 lg:h-auto lg:min-h-0 lg:flex-[3]' : 'min-h-80 flex-1'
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
                  className="text-gold hover:underline"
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
          {panelOpen && (
            <section
              aria-label="Backtest results"
              className="shrink-0 border-t border-line bg-bg lg:min-h-0 lg:flex-[2] lg:shrink lg:overflow-y-auto"
            >
              <ResultsPanel view={view} onClear={clearResults} />
            </section>
          )}
        </div>
      </div>
      <StatusBar ohlc={ohlc} dataset={dataset} timeframe={timeframe} />
    </div>
  )
}

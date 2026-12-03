import { useCallback, useState } from 'react'
import { ApiError } from './api/client'
import type { Timeframe } from './api/types'
import { ChartView } from './features/chart/ChartView'
import { useMarketData } from './features/chart/useMarketData'
import { Header } from './components/layout/Header'
import { StatusBar } from './components/layout/StatusBar'
import { ChartSkeleton, ErrorPanel } from './components/layout/States'
import { Toolbar } from './components/layout/Toolbar'

const SYMBOL = 'XAUUSD'

export default function App() {
  const [timeframe, setTimeframe] = useState<Timeframe>('H1')
  const [resetToken, setResetToken] = useState(0)
  const { state, dataset, retry } = useMarketData(SYMBOL, timeframe)
  const reset = useCallback(() => setResetToken((n) => n + 1), [])
  const ohlc = state.status === 'ready' ? state.ohlc : null

  return (
    <div className="flex h-full flex-col">
      <Header candles={ohlc?.candles ?? []} />
      <Toolbar timeframe={timeframe} onTimeframe={setTimeframe} onReset={reset} />
      <main className="relative min-h-0 flex-1 bg-bg">
        {state.status === 'loading' && <ChartSkeleton />}
        {state.status === 'error' && <ErrorPanel error={state.error} onRetry={retry} />}
        {ohlc && (ohlc.candles.length > 0 ? (
          <ChartView candles={ohlc.candles} timeframe={timeframe} resetToken={resetToken} />
        ) : (
          <ErrorPanel
            error={new ApiError('NO_DATA', 'The dataset is empty for this timeframe.', 404)}
            onRetry={retry}
          />
        ))}
      </main>
      <StatusBar ohlc={ohlc} dataset={dataset} timeframe={timeframe} />
    </div>
  )
}

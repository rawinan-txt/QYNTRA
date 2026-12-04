import { useEffect, useRef, memo } from 'react'
import {
  AreaSeries,
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
} from 'lightweight-charts'
import type { EquityPoint } from '../../api/types'
import { toDrawdownSeries, toEquitySeries } from '../../lib/equityData'
import { THEME } from '../../lib/theme'

interface Props {
  points: readonly EquityPoint[]
}

/** Equity curve (top pane) with drawdown % (bottom pane), built on lightweight-charts. */
function EquityChartImpl({ points }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const equityRef = useRef<ISeriesApi<'Area'> | null>(null)
  const ddRef = useRef<ISeriesApi<'Area'> | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const chart = createChart(host, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: THEME.bg },
        textColor: THEME.muted,
        fontFamily: 'ui-monospace, Consolas, monospace',
        fontSize: 11,
        attributionLogo: false,
        panes: { separatorColor: THEME.line, separatorHoverColor: THEME.lineStrong },
      },
      grid: { vertLines: { color: THEME.line }, horzLines: { color: THEME.line } },
      rightPriceScale: { borderColor: THEME.line },
      timeScale: { borderColor: THEME.line, timeVisible: true, secondsVisible: false, minBarSpacing: 0.01 }, // allow fitContent on ~22k H1 points
      crosshair: {
        vertLine: { color: THEME.faint, labelBackgroundColor: THEME.lineStrong },
        horzLine: { color: THEME.faint, labelBackgroundColor: THEME.lineStrong },
      },
    })
    equityRef.current = chart.addSeries(
      AreaSeries,
      {
        lineColor: THEME.primary,
        topColor: 'rgba(59,130,246,0.28)',
        bottomColor: 'rgba(59,130,246,0.02)',
        lineWidth: 2,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
        title: '',
      },
      0,
    )
    ddRef.current = chart.addSeries(
      AreaSeries,
      {
        lineColor: THEME.down,
        topColor: 'rgba(239,68,68,0.02)',
        bottomColor: 'rgba(239,68,68,0.30)',
        invertFilledArea: true,
        lineWidth: 1,
        priceFormat: { type: 'custom', minMove: 0.01, formatter: (v: number) => `${v.toFixed(2)}%` },
        title: '',
      },
      1,
    )
    chart.panes()[1]?.setStretchFactor(0.35)
    chartRef.current = chart
    return () => {
      chart.remove()
      chartRef.current = null
      equityRef.current = null
      ddRef.current = null
    }
  }, [])

  useEffect(() => {
    equityRef.current?.setData(toEquitySeries(points))
    ddRef.current?.setData(toDrawdownSeries(points))
    chartRef.current?.timeScale().fitContent()
  }, [points])

  return (
    <div className="flex h-full min-h-48 w-full flex-col">
      <ul className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-0.5 border-b border-line bg-surface px-3 py-1.5 text-[11px] text-muted" aria-label="Chart legend">
        <li className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded" style={{ background: THEME.primary }} aria-hidden="true" />
          Equity (USD), top pane
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded" style={{ background: THEME.down }} aria-hidden="true" />
          Drawdown (%), bottom pane
        </li>
      </ul>
      <div ref={hostRef} className="min-h-0 w-full flex-1" role="img" aria-label="Equity curve and drawdown chart (UTC)" />
    </div>
  )
}

/** Memoised: result objects are immutable, so unrelated parent re-renders skip the heavy tables and charts. */
export const EquityChart = memo(EquityChartImpl)

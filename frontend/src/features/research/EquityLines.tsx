import { useEffect, useRef, memo } from 'react'
import {
  ColorType,
  createChart,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts'
import type { EquityXY } from '../../api/types'
import { THEME } from '../../lib/theme'

export interface LineSpec {
  label: string
  color: string
  points: readonly EquityXY[]
}

/** Several equity lines on one time axis (segments are chronological, so they do not overlap). */
function EquityLinesImpl({ series, ariaLabel }: { series: readonly LineSpec[]; ariaLabel: string }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const linesRef = useRef<ISeriesApi<'Line'>[]>([])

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
      },
      grid: { vertLines: { color: THEME.line }, horzLines: { color: THEME.line } },
      rightPriceScale: { borderColor: THEME.line },
      timeScale: { borderColor: THEME.line, timeVisible: true, secondsVisible: false, minBarSpacing: 0.01 }, // fitContent must show every segment (thousands of points)
      crosshair: {
        vertLine: { color: THEME.faint, labelBackgroundColor: THEME.lineStrong },
        horzLine: { color: THEME.faint, labelBackgroundColor: THEME.lineStrong },
      },
    })
    chartRef.current = chart
    return () => {
      chart.remove()
      chartRef.current = null
      linesRef.current = []
    }
  }, [])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    for (const s of linesRef.current) chart.removeSeries(s)
    linesRef.current = series.map((spec) => {
      const line = chart.addSeries(LineSeries, {
        color: spec.color,
        lineWidth: 2,
        title: spec.label,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
        lastValueVisible: false,
        priceLineVisible: false,
      })
      line.setData(spec.points.map((p) => ({ time: p.t as UTCTimestamp, value: p.equity })))
      return line
    })
    chart.timeScale().fitContent()
  }, [series])

  return <div ref={hostRef} className="h-full min-h-48 w-full" role="img" aria-label={ariaLabel} />
}

/** Memoised: result objects are immutable, so unrelated parent re-renders skip the heavy tables and charts. */
export const EquityLines = memo(EquityLinesImpl)

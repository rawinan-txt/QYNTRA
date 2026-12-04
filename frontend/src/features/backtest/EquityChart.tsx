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
        background: { type: ColorType.Solid, color: '#0b0d10' },
        textColor: '#8a94a1',
        fontFamily: 'ui-monospace, Consolas, monospace',
        fontSize: 11,
        attributionLogo: false,
        panes: { separatorColor: '#232a33', separatorHoverColor: '#323b47' },
      },
      grid: { vertLines: { color: '#161b22' }, horzLines: { color: '#161b22' } },
      rightPriceScale: { borderColor: '#232a33' },
      timeScale: { borderColor: '#232a33', timeVisible: true, secondsVisible: false, minBarSpacing: 0.01 }, // allow fitContent on ~22k H1 points
      crosshair: {
        vertLine: { color: '#5d6672', labelBackgroundColor: '#232a33' },
        horzLine: { color: '#5d6672', labelBackgroundColor: '#232a33' },
      },
    })
    equityRef.current = chart.addSeries(
      AreaSeries,
      {
        lineColor: '#d4af37',
        topColor: 'rgba(212,175,55,0.28)',
        bottomColor: 'rgba(212,175,55,0.02)',
        lineWidth: 2,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
        title: 'Equity',
      },
      0,
    )
    ddRef.current = chart.addSeries(
      AreaSeries,
      {
        lineColor: '#ef5350',
        topColor: 'rgba(239,83,80,0.02)',
        bottomColor: 'rgba(239,83,80,0.30)',
        invertFilledArea: true,
        lineWidth: 1,
        priceFormat: { type: 'custom', minMove: 0.01, formatter: (v: number) => `${v.toFixed(2)}%` },
        title: 'DD %',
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
    <div
      ref={hostRef}
      className="h-full min-h-48 w-full"
      role="img"
      aria-label="Equity curve and drawdown chart (UTC)"
    />
  )
}

/** Memoised: result objects are immutable, so unrelated parent re-renders skip the heavy tables and charts. */
export const EquityChart = memo(EquityChartImpl)

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  createSeriesMarkers,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts'
import type { Candle, Timeframe } from '../../api/types'
import { DEFAULT_VISIBLE_BARS, initialVisibleBars, toChartData } from '../../lib/chartData'
import { MARKER_LABEL_MAX_BARS, markersForZoom } from '../../lib/chartMarkers'
import { OhlcLegend } from './OhlcLegend'
import { THEME } from '../../lib/theme'

const UP = THEME.up
const DOWN = THEME.down

interface Props {
  candles: readonly Candle[]
  timeframe: Timeframe
  /** Increment to fit/reset the viewport to recent data. */
  resetToken: number
  /** Backtest trade markers (already mapped); empty/omitted when no backtest is shown. */
  markers?: readonly SeriesMarker<UTCTimestamp>[]
  /** Fit the whole loaded range instead of the recent bars (backtest view). */
  fitAll?: boolean
}

export function ChartView({ candles, timeframe, resetToken, markers, fitAll = false }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null)
  const [hoverTime, setHoverTime] = useState<number | null>(null)
  const [visibleBars, setVisibleBars] = useState<number | null>(null)

  const byTime = useMemo(() => new Map(candles.map((c, i) => [c.t, i])), [candles])
  const byTimeRef = useRef(byTime)
  useEffect(() => {
    byTimeRef.current = byTime
  }, [byTime])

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
        attributionLogo: true,
      },
      grid: { vertLines: { color: THEME.line }, horzLines: { color: THEME.line } },
      rightPriceScale: { borderColor: THEME.line, scaleMargins: { top: 0.08, bottom: 0.06 } },
      timeScale: {
        borderColor: THEME.line,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: THEME.faint, labelBackgroundColor: THEME.lineStrong },
        horzLine: { color: THEME.faint, labelBackgroundColor: THEME.lineStrong },
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
      // lightweight-charts renders timestamps as-is (UTC); the UI labels this explicitly.
    })
    const series = chart.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DOWN,
      borderUpColor: UP,
      borderDownColor: DOWN,
      wickUpColor: UP,
      wickDownColor: DOWN,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
    })
    chart.subscribeCrosshairMove((p) => {
      const t = p.time as UTCTimestamp | undefined
      setHoverTime(t !== undefined && byTimeRef.current.has(t) ? t : null)
    })
    // Bucketed so wheel-zooming does not re-render per tick; only crossing the label threshold matters.
    chart.timeScale().subscribeVisibleLogicalRangeChange((r) =>
      setVisibleBars(r ? (r.to - r.from > MARKER_LABEL_MAX_BARS ? MARKER_LABEL_MAX_BARS + 1 : MARKER_LABEL_MAX_BARS) : null),
    )
    markersRef.current = createSeriesMarkers(series, [])
    chartRef.current = chart
    seriesRef.current = series
    return () => {
      chart.remove()
      chartRef.current = null
      seriesRef.current = null
      markersRef.current = null
    }
  }, [])

  // Set data and show recent bars whenever the dataset/timeframe changes, or reset is requested.
  useEffect(() => {
    const chart = chartRef.current
    const series = seriesRef.current
    if (!chart || !series) return
    series.setData(toChartData(candles))
    const n = candles.length
    const visible = initialVisibleBars(DEFAULT_VISIBLE_BARS[timeframe], hostRef.current?.clientWidth ?? 0)
    chart.timeScale().setVisibleLogicalRange({ from: fitAll ? 0 : Math.max(0, n - visible), to: n + 5 })
    chart.priceScale('right').applyOptions({ autoScale: true })
    setHoverTime(null)
  }, [candles, timeframe, resetToken, fitAll])

  useEffect(() => {
    markersRef.current?.setMarkers(markers ? markersForZoom(markers, visibleBars) : [])
  }, [markers, candles, visibleBars])

  const shown = hoverTime !== null ? byTime.get(hoverTime) : undefined
  const candle = candles[shown ?? candles.length - 1]

  return (
    <div className="relative h-full w-full">
      <div ref={hostRef} className="absolute inset-0" aria-label="XAU/USD candlestick chart" role="img" />
      {candle && <OhlcLegend candle={candle} live={shown === undefined} timeframe={timeframe} />}
    </div>
  )
}

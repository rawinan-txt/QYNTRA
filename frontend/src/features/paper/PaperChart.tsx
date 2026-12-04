import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  createSeriesMarkers,
  LineStyle,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type Time,
} from 'lightweight-charts'
import type { Candle, PaperPosition, PaperTrade } from '../../api/types'
import { toChartData } from '../../lib/chartData'
import { MARKER_LABEL_MAX_BARS, markersForZoom } from '../../lib/chartMarkers'
import { paperMarkers, positionPriceLines } from '../../lib/paperChart'
import { THEME } from '../../lib/theme'

const UP = THEME.up
const DOWN = THEME.down
const VISIBLE_BARS = 120

interface Props {
  candles: readonly Candle[]
  trades: readonly PaperTrade[]
  positions: readonly PaperPosition[]
  /** Changes when the session changes/reloads so the viewport re-fits. */
  sessionKey: string
}

/** Candlesticks of REVEALED candles only (from /paper/sessions/{id}/candles and advance). */
export function PaperChart({ candles, trades, positions, sessionKey }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null)
  const linesRef = useRef<IPriceLine[]>([])
  const [visibleBars, setVisibleBars] = useState<number | null>(null)
  const shownRef = useRef<{ key: string; firstT: number; lastT: number; len: number } | null>(null)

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
      timeScale: { borderColor: THEME.line, timeVisible: true, secondsVisible: false, rightOffset: 6 },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: THEME.faint, labelBackgroundColor: THEME.lineStrong },
        horzLine: { color: THEME.faint, labelBackgroundColor: THEME.lineStrong },
      },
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
      linesRef.current = []
      shownRef.current = null
    }
  }, [])

  // Data: append with update() when only newer candles arrived, else full setData + fit.
  useEffect(() => {
    const chart = chartRef.current
    const series = seriesRef.current
    if (!chart || !series || candles.length === 0) return
    const prev = shownRef.current
    const first = candles[0]!
    const last = candles[candles.length - 1]!
    const appendOnly = prev && prev.key === sessionKey && prev.firstT === first.t && last.t >= prev.lastT && candles.length >= prev.len
    if (appendOnly) {
      const data = toChartData(candles.filter((c) => c.t >= prev.lastT))
      for (const d of data) series.update(d)
    } else {
      series.setData(toChartData(candles))
      const n = candles.length
      chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - VISIBLE_BARS), to: n + 5 })
    }
    shownRef.current = { key: sessionKey, firstT: first.t, lastT: last.t, len: candles.length }
  }, [candles, sessionKey])

  const markers = useMemo(() => paperMarkers(trades, positions, candles), [trades, positions, candles])
  useEffect(() => {
    markersRef.current?.setMarkers(markersForZoom(markers, visibleBars))
  }, [markers, candles, visibleBars])

  const lines = useMemo(() => positionPriceLines(positions), [positions])
  useEffect(() => {
    const series = seriesRef.current
    if (!series) return
    for (const l of linesRef.current) series.removePriceLine(l)
    linesRef.current = lines.map((l) =>
      series.createPriceLine({
        price: l.price,
        color: l.color,
        lineWidth: 1,
        lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid,
        axisLabelVisible: true,
        title: l.title,
      }),
    )
  }, [lines])

  return <div ref={hostRef} className="absolute inset-0" role="img" aria-label="Replay candlestick chart (revealed candles only, UTC)" />
}

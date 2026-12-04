import { useMemo, useState, memo } from 'react'
import type { Candidate } from '../../api/types'
import {
  aggregateHeatmap,
  cellKey,
  divergingColor,
  maxAbsOf,
  type HeatCell,
  type HeatMetric,
} from '../../lib/researchHeatmap'
import { formatParams, formatScore } from '../../lib/researchFormat'
import { Segmented } from './ui'
import { THEME } from '../../lib/theme'

interface Props {
  candidates: readonly Candidate[]
  params: readonly string[]
  objectiveLabel: string
}

const HATCH =
  `repeating-linear-gradient(45deg, ${THEME.surface} 0, ${THEME.surface} 4px, ${THEME.line} 4px, ${THEME.line} 5px)`

function HeatmapImpl({ candidates, params, objectiveLabel }: Props) {
  const [xSel, setX] = useState(params[0] ?? '')
  const [ySel, setY] = useState<string>(params.find((p) => p !== params[0]) ?? '')
  const [metric, setMetric] = useState<HeatMetric>('validation')
  const [hover, setHover] = useState<HeatCell | null>(null)

  const x = params.includes(xSel) ? xSel : (params[0] ?? '')
  const y = ySel && ySel !== x && params.includes(ySel) ? ySel : ''
  const heat = useMemo(() => aggregateHeatmap(candidates, x, y || null, metric), [candidates, x, y, metric])
  const maxAbs = maxAbsOf(heat)
  const aggregated = params.length > (y ? 2 : 1)
  const showText = heat.xs.length <= 14

  if (params.length === 0 || candidates.length === 0) return null

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3 text-xs">
        <label className="flex flex-col gap-1">
          <span className="text-muted">X axis</span>
          <select value={x} onChange={(e) => setX(e.target.value)} className="h-8 rounded-md border border-line-strong bg-bg px-2 pr-7 text-xs text-text">
            {params.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted">Y axis</span>
          <select value={y} onChange={(e) => setY(e.target.value)} className="h-8 rounded-md border border-line-strong bg-bg px-2 pr-7 text-xs text-text">
            <option value="">(none)</option>
            {params.filter((p) => p !== x).map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </label>
        <Segmented
          label="Score source"
          value={metric}
          onChange={setMetric}
          options={[
            { value: 'train', label: 'Train score' },
            { value: 'validation', label: 'Validation score' },
          ]}
        />
      </div>
      <p className="text-[11px] text-faint">
        Colour = {objectiveLabel} on the {metric} segment (green positive, red negative). Hatched = no eligible score.
        White outline = selected configuration.
        {aggregated && ' Other parameters are aggregated by the best score.'}
      </p>
      <div className="overflow-auto rounded border border-line bg-bg p-2">
        <div className="inline-grid gap-px" style={{ gridTemplateColumns: `auto repeat(${heat.xs.length}, minmax(2.25rem, 1fr))` }}>
          {[...heat.ys].reverse().map((yy) => (
            <Row key={String(yy)} yy={yy} heat={heat} yName={y} showText={showText} maxAbs={maxAbs} onHover={setHover} />
          ))}
          <div />
          {heat.xs.map((xx) => (
            <div key={xx} className="num px-1 pt-1 text-center text-[10px] text-faint">{xx}</div>
          ))}
        </div>
        <div className="num mt-1 text-center text-[10px] text-faint">{x}</div>
      </div>
      <div className="num min-h-5 text-[11px] text-muted" aria-live="polite">
        {hover
          ? `${formatParams(hover.params ?? undefined)} · score ${formatScore(hover.score)} · ${hover.count} candidate${hover.count === 1 ? '' : 's'}${hover.selected ? ' · selected' : ''}`
          : 'Hover a cell for details.'}
      </div>
    </div>
  )
}

function Row({
  yy,
  heat,
  yName,
  showText,
  maxAbs,
  onHover,
}: {
  yy: number | null
  heat: ReturnType<typeof aggregateHeatmap>
  yName: string
  showText: boolean
  maxAbs: number
  onHover: (c: HeatCell | null) => void
}) {
  return (
    <>
      <div className="num flex items-center justify-end pr-1.5 text-[10px] text-faint">
        {yy === null ? '' : `${yName} ${yy}`}
      </div>
      {heat.xs.map((xx) => {
        const cell = heat.cells.get(cellKey(xx, yy))
        const has = cell && cell.score !== null
        return (
          <div
            key={xx}
            role="gridcell"
            tabIndex={cell ? 0 : -1}
            title={cell ? `${formatParams(cell.params ?? undefined)} · score ${formatScore(cell.score)}` : 'no candidate'}
            onMouseEnter={() => onHover(cell ?? null)}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(cell ?? null)}
            onBlur={() => onHover(null)}
            className={`num flex h-8 items-center justify-center text-[10px] text-text ${
              cell?.selected ? 'outline-2 -outline-offset-2 outline-text' : ''
            }`}
            style={{
              background: !cell ? 'transparent' : has ? divergingColor(cell.score!, maxAbs) : HATCH,
            }}
          >
            {showText && has ? cell.score!.toFixed(2) : ''}
          </div>
        )
      })}
    </>
  )
}

/** Memoised: result objects are immutable, so unrelated parent re-renders skip the heavy tables and charts. */
export const Heatmap = memo(HeatmapImpl)

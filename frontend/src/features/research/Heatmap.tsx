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
  const [pinned, setPinned] = useState<HeatCell | null>(null)

  const x = params.includes(xSel) ? xSel : (params[0] ?? '')
  const y = ySel && ySel !== x && params.includes(ySel) ? ySel : ''
  const heat = useMemo(() => aggregateHeatmap(candidates, x, y || null, metric), [candidates, x, y, metric])
  const maxAbs = maxAbsOf(heat)
  // A pinned cell belongs to one axis/metric choice; drop it when the grid is rebuilt.
  const livePinned = pinned && [...heat.cells.values()].includes(pinned) ? pinned : null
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
            <Row key={String(yy)} yy={yy} heat={heat} yName={y} showText={showText} maxAbs={maxAbs} onHover={setHover} pinned={livePinned} onPin={(c) => setPinned((p) => (p === c ? null : c))} />
          ))}
          <div />
          {heat.xs.map((xx) => (
            <div key={xx} className="num px-1 pt-1 text-center text-[10px] text-faint">{xx}</div>
          ))}
        </div>
        <div className="num mt-1 text-center text-[10px] text-faint">{x}</div>
      </div>
      <div className="num min-h-5 text-[11px] text-muted" aria-live="polite">
        {(() => {
          const c = hover ?? livePinned
          return c
            ? `${hover ? '' : 'Pinned: '}${formatParams(c.params ?? undefined)} · score ${formatScore(c.score)} · ${c.count} candidate${c.count === 1 ? '' : 's'}${c.selected ? ' · selected' : ''}`
            : 'Hover a cell for details; click to pin it.'
        })()}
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
  pinned,
  onPin,
}: {
  yy: number | null
  heat: ReturnType<typeof aggregateHeatmap>
  yName: string
  showText: boolean
  maxAbs: number
  onHover: (c: HeatCell | null) => void
  pinned: HeatCell | null
  onPin: (c: HeatCell) => void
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
            aria-selected={cell ? pinned === cell : undefined}
            tabIndex={cell ? 0 : -1}
            onClick={() => cell && onPin(cell)}
            onKeyDown={(e) => {
              if (cell && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault()
                onPin(cell)
              }
            }}
            title={cell ? `${formatParams(cell.params ?? undefined)} · score ${formatScore(cell.score)}` : 'no candidate'}
            onMouseEnter={() => onHover(cell ?? null)}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(cell ?? null)}
            onBlur={() => onHover(null)}
            className={`num flex h-8 items-center justify-center text-[10px] text-text transition-[background-color,opacity,box-shadow] duration-[var(--dur-data)] ease-out hover:opacity-80 focus-visible:outline-2 focus-visible:outline-primary motion-reduce:transition-none ${
              cell ? 'cursor-pointer' : ''
            } ${cell?.selected ? 'outline-2 -outline-offset-2 outline-text' : ''} ${
              cell && pinned === cell ? 'shadow-[inset_0_0_0_2px_var(--color-primary)]' : ''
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

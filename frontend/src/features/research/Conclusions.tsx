import { useMemo } from 'react'
import type { ResearchResult } from '../../api/types'
import { Banner, type BannerTone } from '../../components/ui/Banner'
import { buildConclusions, type Severity } from '../../lib/researchConclusions'
import { RESEARCH_DISCLAIMER } from '../../lib/researchFormat'

const TONE: Record<Severity, BannerTone> = { info: 'info', warn: 'warn', danger: 'danger' }

/** The reading of the result, shown before any table: test vs train, regime warning, holdout reuse, backend warnings. */
export function Conclusions({ result }: { result: ResearchResult }) {
  const items = useMemo(() => buildConclusions(result), [result])
  return (
    <section aria-label="Conclusions" className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
      <h2 className="text-[15px] font-semibold text-text">Conclusions</h2>
      <p className="text-xs leading-5 text-muted">
        A reading of this one historical experiment. Details, tables and charts follow below.
      </p>
      <div className="flex flex-col gap-2">
        {items.map((c) => (
          <Banner key={c.key} tone={TONE[c.severity]} title={c.title}>
            {c.text}
          </Banner>
        ))}
        {result.warnings.map((w) => (
          <Banner key={w} tone="warn" title="Warning">
            {w}
          </Banner>
        ))}
      </div>
      <p role="note" className="text-[11px] leading-4 text-faint">{RESEARCH_DISCLAIMER}</p>
    </section>
  )
}

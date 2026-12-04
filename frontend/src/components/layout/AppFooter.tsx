import { useMemo } from 'react'
import { useDatasetInfo } from '../../features/dataset/useDataset'
import { coverageLabel, datasetCoverage } from '../../lib/coverage'

/** Footer for the Research and Paper workspaces: data coverage (from the API) and the standing risk notice. */
export function AppFooter({ children }: { children?: React.ReactNode }) {
  const info = useDatasetInfo()
  const label = useMemo(() => coverageLabel(datasetCoverage(info)), [info])
  return (
    <footer className="shrink-0 border-t border-line bg-surface px-3 py-1.5 text-[11px] leading-5 text-muted sm:px-4">
      <div className="num" aria-label="Data coverage">{label}</div>
      {children}
      <div className="text-faint">
        Personal, non-commercial research &amp; portfolio project. Historical data for research &amp; paper trading only.
        Not investment advice. No real-money trading. Past performance does not predict future results.
      </div>
    </footer>
  )
}

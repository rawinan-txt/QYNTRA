import { lazy, Suspense, useCallback, useState } from 'react'
import { AppFooter } from './components/layout/AppFooter'
import { Header } from './components/layout/Header'
import { LoadingBlock } from './components/layout/States'
import { WorkspaceBar, type Workspace } from './components/layout/Toolbar'
import { TerminalWorkspace } from './features/terminal/TerminalWorkspace'

// Research and Paper are loaded on first use to keep the initial bundle small.
const ResearchWorkspace = lazy(() => import('./features/research/ResearchWorkspace').then((m) => ({ default: m.ResearchWorkspace })))
const PaperWorkspace = lazy(() => import('./features/paper/PaperWorkspace').then((m) => ({ default: m.PaperWorkspace })))

function WorkspaceFallback({ label }: { label: string }) {
  return (
    <div className="flex min-h-0 flex-1 p-3">
      <LoadingBlock label={label} className="flex-1" />
    </div>
  )
}

export default function App() {
  const [workspace, setWorkspace] = useState<Workspace>('terminal')
  const [researchOpened, setResearchOpened] = useState(false)
  const switchWorkspace = useCallback((w: Workspace) => {
    if (w === 'research') setResearchOpened(true)
    setWorkspace(w)
  }, [])

  return (
    <div className="h-full">
      {/* No-leak rule (docs/PAPER_TRADING.md §1): the terminal loads full-history /ohlc, so it is unmounted while Paper is open. */}
      {workspace !== 'paper' && <TerminalWorkspace workspace={workspace} onWorkspace={switchWorkspace} />}
      {researchOpened && (
        <div className={workspace === 'research' ? 'flex h-full min-w-0 flex-col overflow-x-hidden' : 'hidden'}>
          <Header context="Historical data" />
          <WorkspaceBar workspace={workspace} onWorkspace={switchWorkspace} />
          <Suspense fallback={<WorkspaceFallback label="Loading research workspace" />}>
            <ResearchWorkspace active />
          </Suspense>
          <AppFooter />
        </div>
      )}
      {workspace === 'paper' && (
        <div className="flex h-full min-w-0 flex-col overflow-x-hidden">
          <Header context="Historical replay" />
          <WorkspaceBar workspace={workspace} onWorkspace={switchWorkspace}>
            <span className="ml-auto rounded border border-gold/50 px-2 py-0.5 text-[10px] uppercase tracking-wider text-gold">
              Simulated · historical replay
            </span>
          </WorkspaceBar>
          <Suspense fallback={<WorkspaceFallback label="Loading paper trading workspace" />}>
            <PaperWorkspace />
          </Suspense>
          <AppFooter>
            <div className="text-muted">Simulated · historical replay. No live prices, no broker, no real orders.</div>
          </AppFooter>
        </div>
      )}
    </div>
  )
}

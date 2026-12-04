import { useCallback, useState } from 'react'
import { Header } from './components/layout/Header'
import { WorkspaceBar, type Workspace } from './components/layout/Toolbar'
import { PaperWorkspace } from './features/paper/PaperWorkspace'
import { ResearchWorkspace } from './features/research/ResearchWorkspace'
import { TerminalWorkspace } from './features/terminal/TerminalWorkspace'

function SimpleFooter({ children }: { children?: React.ReactNode }) {
  return (
    <footer className="shrink-0 border-t border-line bg-surface px-3 py-1.5 text-[11px] leading-5 text-faint sm:px-4">
      {children}
      <div>
        Personal, non-commercial research &amp; portfolio project. Historical data for research &amp; paper trading only.
        Not investment advice. No real-money trading.
      </div>
    </footer>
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
        <div className={workspace === 'research' ? 'flex h-full flex-col' : 'hidden'}>
          <Header candles={[]} />
          <WorkspaceBar workspace={workspace} onWorkspace={switchWorkspace} />
          <ResearchWorkspace active />
          <SimpleFooter />
        </div>
      )}
      {workspace === 'paper' && (
        <div className="flex h-full flex-col">
          <Header candles={[]} />
          <WorkspaceBar workspace={workspace} onWorkspace={switchWorkspace}>
            <span className="ml-auto rounded border border-gold/50 px-2 py-0.5 text-[10px] uppercase tracking-wider text-gold">
              Simulated · historical replay
            </span>
          </WorkspaceBar>
          <PaperWorkspace />
          <SimpleFooter>Simulated · historical replay. No live prices, no broker, no real orders.</SimpleFooter>
        </div>
      )}
    </div>
  )
}

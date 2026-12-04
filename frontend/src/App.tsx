import { lazy, Suspense, useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from 'react'
import { WORKSPACE_LABEL, type Navigate, type NavIntent, type WorkspaceId } from './app/navigation'
import { AppFooter } from './components/layout/AppFooter'
import { MobileDrawer } from './components/layout/MobileDrawer'
import { Sidebar } from './components/layout/Sidebar'
import { LoadingBlock } from './components/layout/States'
import { TopBar } from './components/layout/TopBar'
import { OverviewWorkspace } from './features/overview/OverviewWorkspace'
import { hashFor, initialShellState, isHidden, isMounted, loadCollapsed, saveCollapsed, shellReducer, workspaceFromHash } from './lib/shellNav'

// Heavy workspaces load on first use to keep the initial bundle small.
const TerminalWorkspace = lazy(() => import('./features/terminal/TerminalWorkspace').then((m) => ({ default: m.TerminalWorkspace })))
const ResearchWorkspace = lazy(() => import('./features/research/ResearchWorkspace').then((m) => ({ default: m.ResearchWorkspace })))
const PaperWorkspace = lazy(() => import('./features/paper/PaperWorkspace').then((m) => ({ default: m.PaperWorkspace })))
const LibraryWorkspace = lazy(() => import('./features/library/LibraryWorkspace').then((m) => ({ default: m.LibraryWorkspace })))

function Fallback({ label }: { label: string }) {
  return (
    <div className="flex min-h-0 flex-1 p-3">
      <LoadingBlock label={label} className="flex-1" />
    </div>
  )
}

function Slot({ hidden, id, children }: { hidden: boolean; id: WorkspaceId; children: ReactNode }) {
  return (
    <div data-workspace={id} hidden={hidden} className={hidden ? 'hidden' : 'gq-page flex h-full min-h-0 min-w-0 flex-col'}>
      <Suspense fallback={<Fallback label={`Loading ${WORKSPACE_LABEL[id]}`} />}>{children}</Suspense>
    </div>
  )
}

export default function App() {
  const [state, dispatch] = useReducer(shellReducer, undefined, () => initialShellState(workspaceFromHash(window.location.hash) ?? 'overview'))
  const [collapsed, setCollapsed] = useState(() => loadCollapsed(typeof localStorage === 'undefined' ? null : localStorage))
  const [drawer, setDrawer] = useState(false)
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)

  const navigate: Navigate = useCallback((to: WorkspaceId, intent?: NavIntent) => {
    dispatch({ type: 'navigate', to, intent })
    if (window.location.hash !== hashFor(to)) window.location.hash = hashFor(to)
  }, [])

  // Browser back/forward and manual hash edits (no router dependency, no page reload).
  useEffect(() => {
    const onHash = () => {
      const w = workspaceFromHash(window.location.hash)
      if (w) dispatch({ type: 'navigate', to: w })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    document.title = `${WORKSPACE_LABEL[state.active]} · GoldQuant Lab`
    if (first.current) {
      first.current = false
      return
    }
    main.current?.focus({ preventScroll: true }) // announce the new workspace to keyboard / screen-reader users
  }, [state.active])

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      saveCollapsed(typeof localStorage === 'undefined' ? null : localStorage, !c)
      return !c
    })
  }, [])

  const props = (id: WorkspaceId) => ({
    active: state.active === id,
    intent: state.intents[id] ?? null,
    onIntentHandled: () => dispatch({ type: 'intent-handled', id }),
    navigate,
  })
  const slot = (id: WorkspaceId) => isHidden(state, id)

  return (
    <div className="flex h-full flex-col">
      <a href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus() }} className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[200] focus:rounded-md focus:bg-primary-strong focus:px-3 focus:py-2 focus:text-sm focus:text-white">
        Skip to content
      </a>
      <TopBar active={state.active} onMenu={() => setDrawer(true)} />
      <MobileDrawer open={drawer} active={state.active} onNavigate={navigate} onClose={() => setDrawer(false)} />
      <div className="flex min-h-0 flex-1">
        <Sidebar active={state.active} onNavigate={navigate} collapsed={collapsed} onToggle={toggleCollapsed} />
        <main id="main" ref={main} tabIndex={-1} aria-label={WORKSPACE_LABEL[state.active]} className="min-h-0 min-w-0 flex-1 overflow-hidden outline-none">
          {isMounted(state, 'overview') && (
            <Slot id="overview" hidden={slot('overview')}>
              <OverviewWorkspace {...props('overview')} />
            </Slot>
          )}
          {/* No-leak rule (docs/PAPER_TRADING.md §1): Terminal loads full-history /ohlc, so it is never mounted together with Paper. */}
          {isMounted(state, 'terminal') && (
            <Slot id="terminal" hidden={slot('terminal')}>
              <TerminalWorkspace {...props('terminal')} />
            </Slot>
          )}
          {isMounted(state, 'research') && (
            <Slot id="research" hidden={slot('research')}>
              <ResearchWorkspace {...props('research')} />
            </Slot>
          )}
          {isMounted(state, 'paper') && (
            <Slot id="paper" hidden={false}>
              <PaperWorkspace {...props('paper')} sessionId={state.paperSessionId} onSessionChange={(id) => dispatch({ type: 'paper-session', id })} />
            </Slot>
          )}
          {isMounted(state, 'library') && (
            <Slot id="library" hidden={slot('library')}>
              <LibraryWorkspace {...props('library')} />
            </Slot>
          )}
        </main>
      </div>
      {/* Terminal has its own status bar (data provenance + risk notice), so the shared footer is not repeated there. */}
      {state.active !== 'terminal' && <AppFooter />}
    </div>
  )
}

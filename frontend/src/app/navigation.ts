/**
 * Shared navigation contract between the app shell (components/**, App.tsx) and the workspaces (features/**).
 * Owned by the Lead. Both frontend teammates import from here; neither edits it without asking the Lead.
 *
 * Mounting rules (no-leak rule, docs/PAPER_TRADING.md §1):
 * - Terminal (the only workspace that loads full-history /ohlc candles) and Paper are NEVER mounted at the same time.
 *   Opening Paper unmounts Terminal; opening Terminal unmounts Paper. No module-level cache of /ohlc responses.
 * - Overview, Research and Library never call /ohlc. They may stay mounted (hidden) once opened, to keep their state.
 * - Paper keeps no state of its own that must survive unmounting: the backend owns the session. The shell remembers
 *   the open session id (`paperSessionId`) so returning to Paper resumes it.
 * - Hidden workspaces receive active=false and must stop timers/polling loops that are not needed (e.g. replay Play).
 */
export type WorkspaceId = 'overview' | 'terminal' | 'research' | 'paper' | 'library'

export const WORKSPACE_ORDER: readonly WorkspaceId[] = ['overview', 'terminal', 'research', 'paper', 'library']

export const WORKSPACE_LABEL: Record<WorkspaceId, string> = {
  overview: 'Overview',
  terminal: 'Trading Terminal',
  research: 'Quant Research',
  paper: 'Paper Trading',
  library: 'Research Library',
}

/** Cross-workspace requests, e.g. quick actions on the Overview or "Open" in the Library. */
export type NavIntent =
  | { type: 'open-backtest' }                       // terminal: open the backtest panel
  | { type: 'new-research'; kind: 'optimize' | 'walk_forward' } // research: focus the setup for this kind
  | { type: 'open-research-result'; id: string }    // research: re-open a saved result (GET /research/reports/{id})
  | { type: 'new-paper-session' }                   // paper: start the guided setup
  | { type: 'resume-paper-session'; id: string }    // paper: open this session

export type Navigate = (to: WorkspaceId, intent?: NavIntent) => void

/** Props every workspace component receives from the shell. */
export interface WorkspaceProps {
  active: boolean
  /** Pending intent for this workspace (null when none). Call onIntentHandled() once acted upon. */
  intent: NavIntent | null
  onIntentHandled: () => void
  navigate: Navigate
}

/** Extra props for Paper so the shell can resume the open session after Paper was unmounted. */
export interface PaperWorkspaceProps extends WorkspaceProps {
  sessionId: string | null
  onSessionChange: (id: string | null) => void
}

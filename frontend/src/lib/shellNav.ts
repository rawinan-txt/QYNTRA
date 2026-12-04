import { WORKSPACE_ORDER, type NavIntent, type WorkspaceId } from '../app/navigation'

/**
 * Pure shell navigation state (mounting rules of app/navigation.ts):
 * - Terminal and Paper are never mounted together: opening Paper drops Terminal, opening Terminal drops Paper.
 * - Paper is mounted only while active; the shell remembers `paperSessionId` so returning resumes it.
 * - Overview / Research / Library / Terminal stay mounted (hidden) once opened.
 */
export interface ShellState {
  active: WorkspaceId
  opened: WorkspaceId[]
  paperSessionId: string | null
  intents: Partial<Record<WorkspaceId, NavIntent>>
}

export type ShellAction =
  | { type: 'navigate'; to: WorkspaceId; intent?: NavIntent }
  | { type: 'intent-handled'; id: WorkspaceId }
  | { type: 'paper-session'; id: string | null }

export function initialShellState(active: WorkspaceId = 'overview'): ShellState {
  return { active, opened: [active], paperSessionId: null, intents: {} }
}

export function shellReducer(s: ShellState, a: ShellAction): ShellState {
  switch (a.type) {
    case 'navigate': {
      let opened = s.opened.includes(a.to) ? s.opened : [...s.opened, a.to]
      if (a.to === 'paper') opened = opened.filter((w) => w !== 'terminal')
      if (a.to === 'terminal') opened = opened.filter((w) => w !== 'paper')
      const intents = { ...s.intents }
      if (a.intent) intents[a.to] = a.intent
      let paperSessionId = s.paperSessionId
      if (a.intent?.type === 'new-paper-session') paperSessionId = null
      return { ...s, active: a.to, opened, intents, paperSessionId }
    }
    case 'intent-handled': {
      if (!s.intents[a.id]) return s
      const intents = { ...s.intents }
      delete intents[a.id]
      return { ...s, intents }
    }
    case 'paper-session':
      return s.paperSessionId === a.id ? s : { ...s, paperSessionId: a.id }
  }
}

export function isMounted(s: ShellState, w: WorkspaceId): boolean {
  if (w === 'paper') return s.active === 'paper'
  return s.opened.includes(w)
}

/** Whether a workspace is mounted but hidden. */
export function isHidden(s: ShellState, w: WorkspaceId): boolean {
  return isMounted(s, w) && s.active !== w
}

export const SIDEBAR_KEY = 'gq.sidebar.collapsed'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export function loadCollapsed(storage: StorageLike | null): boolean {
  try {
    return storage?.getItem(SIDEBAR_KEY) === '1'
  } catch {
    return false
  }
}

export function saveCollapsed(storage: StorageLike | null, collapsed: boolean): void {
  try {
    storage?.setItem(SIDEBAR_KEY, collapsed ? '1' : '0')
  } catch {
    /* storage unavailable (private mode): the preference is simply not remembered */
  }
}

export function workspaceFromHash(hash: string): WorkspaceId | null {
  const id = hash.replace(/^#\/?/, '')
  return (WORKSPACE_ORDER as readonly string[]).includes(id) ? (id as WorkspaceId) : null
}

export function hashFor(w: WorkspaceId): string {
  return `#/${w}`
}

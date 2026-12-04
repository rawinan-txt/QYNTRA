import { WORKSPACE_LABEL, WORKSPACE_ORDER, type WorkspaceId } from '../../app/navigation'
import { hashFor } from '../../lib/shellNav'
import { Icon, type IconName } from '../ui/Icon'

export const WORKSPACE_ICON: Record<WorkspaceId, IconName> = {
  overview: 'overview',
  terminal: 'terminal',
  research: 'research',
  paper: 'paper',
  library: 'library',
}

interface Props {
  active: WorkspaceId
  onNavigate: (w: WorkspaceId) => void
  /** Icons only (desktop collapsed state). Labels stay available as accessible names and tooltips. */
  collapsed?: boolean
  /** Larger touch targets for the mobile drawer. */
  touch?: boolean
}

/** List of workspace links with aria-current on the active one. Real anchors so middle-click / copy link work. */
export function NavList({ active, onNavigate, collapsed = false, touch = false }: Props) {
  return (
    <ul className="flex flex-col gap-1">
      {WORKSPACE_ORDER.map((w) => {
        const current = w === active
        return (
          <li key={w}>
            <a
              href={hashFor(w)}
              aria-current={current ? 'page' : undefined}
              aria-label={collapsed ? WORKSPACE_LABEL[w] : undefined}
              title={collapsed ? WORKSPACE_LABEL[w] : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
                e.preventDefault()
                onNavigate(w)
              }}
              className={`flex items-center gap-3 rounded-md border-l-2 px-3 text-[13px] font-medium transition-colors ${touch ? 'h-11' : 'h-9'} ${collapsed ? 'justify-center px-0' : ''} ${
                current ? 'border-primary bg-gradient-to-r from-primary/15 to-primary/[0.03] text-text shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]' : 'border-transparent text-muted hover:bg-surface-2 hover:text-text'
              }`}
            >
              <Icon name={WORKSPACE_ICON[w]} size={18} className={current ? 'text-primary' : ''} />
              {!collapsed && <span className="truncate">{WORKSPACE_LABEL[w]}</span>}
            </a>
          </li>
        )
      })}
    </ul>
  )
}

import { useId } from 'react'
import type { WorkspaceId } from '../../app/navigation'
import { IconButton } from '../ui/Button'
import { NavList } from './Nav'

/** Desktop (>= 1024px) collapsible sidebar. The collapsed state is owned and persisted by the shell. */
export function Sidebar({ active, onNavigate, collapsed, onToggle }: { active: WorkspaceId; onNavigate: (w: WorkspaceId) => void; collapsed: boolean; onToggle: () => void }) {
  const navId = useId()
  return (
    <aside className={`hidden shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-150 lg:flex ${collapsed ? 'w-14' : 'w-56'}`}>
      <nav id={navId} aria-label="Workspaces" className="min-h-0 flex-1 overflow-y-auto p-2">
        <NavList active={active} onNavigate={onNavigate} collapsed={collapsed} />
      </nav>
      <div className={`flex border-t border-line p-2 ${collapsed ? 'justify-center' : 'justify-end'}`}>
        <IconButton
          icon={collapsed ? 'chevron-right' : 'chevron-left'}
          label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          aria-controls={navId}
          onClick={onToggle}
        />
      </div>
    </aside>
  )
}

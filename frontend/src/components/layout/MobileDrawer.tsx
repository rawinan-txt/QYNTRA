import { useRef } from 'react'
import type { WorkspaceId } from '../../app/navigation'
import { IconButton } from '../ui/Button'
import { useFocusTrap } from '../ui/useFocusTrap'
import { NavList } from './Nav'

/** Navigation drawer for viewports < 1024px. Focus trapped, Escape/backdrop closes, focus returns to the menu button. */
export function MobileDrawer({ open, active, onNavigate, onClose }: { open: boolean; active: WorkspaceId; onNavigate: (w: WorkspaceId) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useFocusTrap(ref, open, onClose)
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[90] lg:hidden">
      <div className="absolute inset-0 bg-black/60" aria-hidden="true" onClick={onClose} />
      <div ref={ref} role="dialog" aria-modal="true" aria-label="Navigation" tabIndex={-1} className="absolute inset-y-0 left-0 flex w-64 max-w-[85vw] flex-col border-r border-line-strong bg-surface shadow-pop">
        <div className="flex h-12 items-center justify-between border-b border-line px-3">
          <span className="flex flex-col leading-tight"><span className="text-[15px] font-semibold tracking-tight text-text">QYNTRA</span><span className="text-[11px] text-faint">Markets. Decoded.</span></span>
          <IconButton icon="close" label="Close navigation" onClick={onClose} />
        </div>
        <nav aria-label="Workspaces" className="min-h-0 flex-1 overflow-y-auto p-2">
          <NavList active={active} touch onNavigate={(w) => { onNavigate(w); onClose() }} />
        </nav>
      </div>
    </div>
  )
}

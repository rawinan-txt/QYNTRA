import type { WorkspaceId } from '../../app/navigation'
import { WORKSPACE_LABEL } from '../../app/navigation'
import { Badge } from '../ui/Badge'
import { IconButton } from '../ui/Button'

/**
 * Compact top bar: brand, current workspace (h1) and an honest data-status chip.
 * Never says "live": prices are historical BID candles in UTC.
 */
export function TopBar({ active, onMenu }: { active: WorkspaceId; onMenu: () => void }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface px-2 sm:gap-3 sm:px-3">
      <IconButton icon="menu" label="Open navigation" size="lg" className="lg:hidden" onClick={onMenu} />
      <span className="hidden whitespace-nowrap text-[15px] font-semibold tracking-tight text-text sm:inline" title="QYNTRA · Markets. Decoded.">QYNTRA</span>
      <span className="hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
      <h1 className="min-w-0 flex-1 truncate text-[13px] font-medium text-text sm:flex-none sm:text-muted">{WORKSPACE_LABEL[active]}</h1>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {active === 'paper' && <span className="hidden md:inline-flex"><Badge tone="warn">Simulated · historical replay</Badge></span>}
        <Badge tone="neutral" className="num">
          <span className="sm:hidden">Historical · BID · UTC</span>
          <span className="hidden sm:inline">Historical data · BID · UTC</span>
        </Badge>
      </div>
    </header>
  )
}

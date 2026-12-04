import type { StrategyInfo } from '../api/types'

/**
 * Human-readable strategy name. Uses the name served by GET /strategies when available;
 * otherwise a tidy version of the id ("rsi_reversion" -> "Rsi reversion"). Never invents a name.
 */
export function strategyLabel(id: string, strategies?: readonly Pick<StrategyInfo, 'id' | 'name'>[] | null): string {
  const hit = strategies?.find((s) => s.id === id)
  if (hit?.name) return hit.name
  const words = id.replace(/[_-]+/g, ' ').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : id
}

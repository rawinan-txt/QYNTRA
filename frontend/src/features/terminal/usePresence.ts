import { useEffect, useState } from 'react'
import { prefersReducedMotion } from '../../lib/motion'

/** Delay (ms) a panel stays mounted after closing so its exit fade can play. Matches --dur-panel. */
export const EXIT_MS = 200

/**
 * Keeps a panel mounted while its exit transition runs.
 * `mounted` is true while open or closing; `visible` drives the opacity/transform class.
 * With reduced motion the panel unmounts immediately.
 */
export function usePresence(open: boolean, exitMs: number = EXIT_MS): { mounted: boolean; visible: boolean } {
  const [lingering, setLingering] = useState(false)
  const [prevOpen, setPrevOpen] = useState(open)
  if (prevOpen !== open) {
    setPrevOpen(open)
    // Closing: linger for the exit fade (unless reduced motion). Re-opening cancels it.
    setLingering(!open && !prefersReducedMotion())
  }
  useEffect(() => {
    if (!lingering) return
    const id = window.setTimeout(() => setLingering(false), exitMs)
    return () => window.clearTimeout(id)
  }, [lingering, exitMs])
  return { mounted: open || lingering, visible: open }
}

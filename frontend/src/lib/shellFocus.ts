/** Selector for keyboard-focusable elements inside a dialog/drawer (focus trap). */
export const focusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/**
 * Roving-tabindex keyboard handling for tabs / segmented controls.
 * Returns the index to move to, or null when the key is not handled. Skips disabled items and wraps.
 */
export function nextTabIndex(key: string, current: number, enabled: readonly boolean[]): number | null {
  const n = enabled.length
  if (n === 0 || !enabled.some(Boolean)) return null
  let step: number
  let start = current
  if (key === 'ArrowRight' || key === 'ArrowDown') step = 1
  else if (key === 'ArrowLeft' || key === 'ArrowUp') step = -1
  else if (key === 'Home') {
    start = -1
    step = 1
  } else if (key === 'End') {
    start = n
    step = -1
  } else {
    return null
  }
  let i = start
  for (let k = 0; k < n; k++) {
    i = (i + step + n) % n
    if (enabled[i]) return i
  }
  return null
}

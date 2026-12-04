export interface TipPosition {
  left: number
  top?: number
  bottom?: number
}

export const TIP_WIDTH = 256
const MARGIN = 8
const TIP_HEIGHT_ESTIMATE = 120

/** Fixed-position coordinates for a tooltip anchored under `anchor`, kept inside the viewport (flips above if needed). */
export function tooltipPosition(
  anchor: { left: number; top: number; bottom: number },
  viewport: { width: number; height: number },
): TipPosition {
  const width = Math.min(TIP_WIDTH, viewport.width - 2 * MARGIN)
  const left = Math.max(MARGIN, Math.min(anchor.left, viewport.width - width - MARGIN))
  if (anchor.bottom + 4 + TIP_HEIGHT_ESTIMATE > viewport.height && anchor.top > TIP_HEIGHT_ESTIMATE) {
    return { left, bottom: viewport.height - anchor.top + 4 }
  }
  return { left, top: anchor.bottom + 4 }
}

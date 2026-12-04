import { useEffect, useId, useRef, useState } from 'react'
import { glossaryFor } from '../../lib/glossary'
import { tooltipPosition, type TipPosition } from '../../lib/tooltipPosition'

/**
 * A label with an optional explanation. The "?" button is focusable; the tooltip shows on hover and keyboard
 * focus, is linked with aria-describedby and dismissed with Escape or scrolling. It is `position: fixed`, so
 * scrolling tables and panels never clip it. Unknown labels render as plain text.
 */
export function Term({ label, text }: { label: string; text?: string }) {
  const tip = text ?? glossaryFor(label)
  const id = useId()
  const [pos, setPos] = useState<TipPosition | null>(null)
  const ref = useRef<HTMLSpanElement>(null)
  const openedAt = useRef(0)

  useEffect(() => {
    if (!pos) return
    // Focusing the button can scroll it into view: right after opening, re-anchor instead of dismissing.
    const close = () => {
      const r = ref.current?.getBoundingClientRect()
      if (r && Date.now() - openedAt.current <= 300) setPos(tooltipPosition(r, { width: window.innerWidth, height: window.innerHeight }))
      else setPos(null)
    }
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [pos])

  if (!tip) return <>{label}</>

  const show = () => {
    const r = ref.current?.getBoundingClientRect()
    openedAt.current = Date.now()
    if (r) setPos(tooltipPosition(r, { width: window.innerWidth, height: window.innerHeight }))
  }
  return (
    <span ref={ref} className="inline-flex items-center gap-1" onMouseEnter={show} onMouseLeave={() => setPos(null)}>
      <span>{label}</span>
      <button
        type="button"
        aria-label={`About ${label}`}
        aria-describedby={id}
        onFocus={show}
        onBlur={() => setPos(null)}
        onKeyDown={(e) => e.key === 'Escape' && setPos(null)}
        className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-full border border-line-strong text-[9px] leading-none text-muted hover:border-primary hover:text-primary"
      >
        ?
      </button>
      <span
        id={id}
        role="tooltip"
        style={pos ?? undefined}
        className={`pointer-events-none fixed z-50 w-64 max-w-[calc(100vw-1rem)] rounded border border-line-strong bg-surface-2 px-2.5 py-2 text-left text-[11px] font-normal normal-case leading-4 tracking-normal text-text shadow-lg ${
          pos ? 'block' : 'hidden'
        }`}
      >
        {tip}
      </span>
    </span>
  )
}

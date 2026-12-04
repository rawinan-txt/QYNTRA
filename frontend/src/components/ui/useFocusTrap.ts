import { useEffect, useRef, type RefObject } from 'react'
import { focusableSelector } from '../../lib/shellFocus'

/**
 * While `open`: move focus into `ref`, trap Tab / Shift+Tab inside it, call onClose on Escape (unless `busy`),
 * and return focus to the previously focused element on close. Elements marked data-autofocus win initial focus.
 */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void, busy = false, skipFirst = false) {
  const closeRef = useRef(onClose)
  const busyRef = useRef(busy)
  useEffect(() => {
    closeRef.current = onClose
    busyRef.current = busy
  })
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    const el = ref.current
    const focusables = () => Array.from(el?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])
    const first = el?.querySelector<HTMLElement>('[data-autofocus]') ?? (skipFirst ? focusables()[1] : undefined) ?? focusables()[0] ?? el
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (busyRef.current) return
        e.stopPropagation()
        closeRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const f = focusables()
      if (f.length === 0) {
        e.preventDefault()
        return
      }
      const idx = f.indexOf(document.activeElement as HTMLElement)
      if (e.shiftKey && idx <= 0) {
        e.preventDefault()
        f[f.length - 1]!.focus()
      } else if (!e.shiftKey && (idx === f.length - 1 || idx === -1)) {
        e.preventDefault()
        f[0]!.focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      if (opener && document.contains(opener)) opener.focus()
    }
  }, [open, ref, skipFirst])
}

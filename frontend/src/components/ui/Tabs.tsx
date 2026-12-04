import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { nextTabIndex } from '../../lib/shellFocus'

export interface TabItem<T extends string> {
  id: T
  label: ReactNode
  disabled?: boolean
}

interface Common<T extends string> {
  items: readonly TabItem<T>[]
  value: T
  onChange: (v: T) => void
  'aria-label': string
  className?: string
}

function useArrowKeys<T extends string>({ items, value, onChange }: Common<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKeyDown = (e: KeyboardEvent) => {
    const enabled = items.map((i) => !i.disabled)
    const cur = items.findIndex((i) => i.id === value)
    const next = nextTabIndex(e.key, cur, enabled)
    if (next === null) return
    e.preventDefault()
    onChange(items[next]!.id)
    refs.current[next]?.focus()
  }
  return { refs, onKeyDown }
}

/** Tabs with roving tabindex and arrow-key navigation. Render the tabpanel yourself with id `${tabId(value)}` semantics via aria-labelledby if needed. */
export function Tabs<T extends string>(props: Common<T>) {
  const { items, value, onChange, className } = props
  const uid = useId()
  const { refs, onKeyDown } = useArrowKeys(props)
  return (
    <div role="tablist" aria-label={props['aria-label']} onKeyDown={onKeyDown} className={`flex gap-1 overflow-x-auto border-b border-line ${className ?? ''}`}>
      {items.map((it, i) => {
        const selected = it.id === value
        return (
          <button
            key={it.id}
            ref={(el) => { refs.current[i] = el }}
            id={`${uid}-${it.id}`}
            role="tab"
            type="button"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={it.disabled}
            onClick={() => onChange(it.id)}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium transition-colors disabled:opacity-45 ${selected ? 'border-primary text-text' : 'border-transparent text-muted hover:text-text'}`}
          >
            {it.label}
          </button>
        )
      })}
    </div>
  )
}

/** Compact pill group (radio-group semantics) for choosing one of a few values, e.g. timeframe or kind. */
export function SegmentedControl<T extends string>(props: Common<T> & { size?: 'sm' | 'md' }) {
  const { items, value, onChange, className, size = 'md' } = props
  const { refs, onKeyDown } = useArrowKeys(props)
  return (
    <div role="radiogroup" aria-label={props['aria-label']} onKeyDown={onKeyDown} className={`inline-flex rounded-md border border-line bg-bg p-0.5 ${className ?? ''}`}>
      {items.map((it, i) => {
        const selected = it.id === value
        return (
          <button
            key={it.id}
            ref={(el) => { refs.current[i] = el }}
            role="radio"
            type="button"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={it.disabled}
            onClick={() => onChange(it.id)}
            className={`rounded-sm px-2.5 text-xs font-medium transition-colors disabled:opacity-45 ${size === 'sm' ? 'h-6' : 'h-7'} ${selected ? 'bg-surface-2 text-text shadow-card ring-1 ring-primary/50' : 'text-muted hover:text-text'}`}
          >
            {it.label}
          </button>
        )
      })}
    </div>
  )
}

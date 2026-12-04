import { useId, useState, type ReactNode } from 'react'
import { Icon } from '../../components/ui/Icon'

/** Collapsible group (Basic vs Advanced). Content stays mounted when closed so field state and validation persist. */
export function Disclosure({
  title,
  summary,
  defaultOpen = false,
  reveal = false,
  children,
}: {
  title: string
  summary?: ReactNode
  defaultOpen?: boolean
  /** Opens the group when it turns true (e.g. a failed submit with errors inside). */
  reveal?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const [wasReveal, setWasReveal] = useState(reveal)
  if (reveal !== wasReveal) {
    setWasReveal(reveal)
    if (reveal) setOpen(true)
  }
  const id = useId()
  return (
    <section className="rounded-md border border-line bg-bg/40">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} className="shrink-0 text-muted" />
        <span className="text-[13px] font-semibold text-text">{title}</span>
        {summary && <span className="ml-auto truncate text-[11px] text-faint">{summary}</span>}
      </button>
      <div id={id} hidden={!open} className="flex flex-col gap-3 border-t border-line px-3 py-3">
        {children}
      </div>
    </section>
  )
}

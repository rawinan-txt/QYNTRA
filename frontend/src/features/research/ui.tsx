import type { Tone } from '../../lib/backtestFormat'
import { Term } from '../../components/ui/Term'

export const TONE_CLASS: Record<Tone, string> = { up: 'text-up', down: 'text-down', neutral: 'text-text' }

export function Section({
  title,
  children,
  aside,
}: {
  title: string
  children: React.ReactNode
  aside?: React.ReactNode
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <h3 className="text-[10px] font-medium uppercase tracking-widest text-faint">{title}</h3>
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

export function Badge({ children, tone = 'gold' }: { children: React.ReactNode; tone?: 'gold' | 'up' | 'muted' | 'down' }) {
  const cls = {
    gold: 'border-gold/60 text-gold',
    up: 'border-up/60 text-up',
    down: 'border-down/60 text-down',
    muted: 'border-line-strong text-muted',
  }[tone]
  return <span className={`rounded border px-1.5 py-px text-[10px] uppercase tracking-wider ${cls}`}>{children}</span>
}

export function Warning({ children }: { children: React.ReactNode }) {
  return (
    <li className="rounded border-l-4 border-gold bg-gold/10 px-3 py-2 text-xs leading-4 text-gold">⚠ {children}</li>
  )
}

export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: T
  onChange: (v: T) => void
  options: readonly { value: T; label: string }[]
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded border border-line bg-bg p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-sm px-2.5 py-1 text-xs transition-colors ${
            o.value === value ? 'bg-surface-2 text-gold' : 'text-muted hover:text-text'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Stat({ label, value, tone = 'neutral', hint }: { label: string; value: string; tone?: Tone; hint?: string }) {
  return (
    <div className="rounded border border-line bg-surface px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-muted"><Term label={label} /></div>
      <div className={`num text-base font-medium ${TONE_CLASS[tone]}`}>{value}</div>
      {hint && <div className="num text-[10px] text-faint">{hint}</div>}
    </div>
  )
}

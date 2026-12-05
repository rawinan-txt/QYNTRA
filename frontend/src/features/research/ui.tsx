import type { Tone } from '../../lib/backtestFormat'
import { Badge as UiBadge, type BadgeTone } from '../../components/ui/Badge'
import { Stat as UiStat } from '../../components/ui/Stat'
import { SegmentedControl } from '../../components/ui/Tabs'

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
    <section aria-label={title} className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h3 className="text-[13px] font-semibold text-text">{title}</h3>
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

/** Research badge; 'muted' maps to the neutral tone of components/ui/Badge. */
export function Badge({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'primary' | 'info' | 'up' | 'muted' | 'down' | 'warn' }) {
  const t: BadgeTone = tone === 'muted' ? 'neutral' : tone
  return <UiBadge tone={t}>{children}</UiBadge>
}

export function Warning({ children }: { children: React.ReactNode }) {
  return (
    <li className="rounded-md border border-warn/40 border-l-4 border-l-warn bg-warn/10 px-3 py-2 text-xs leading-5 text-text">
      <span className="font-medium text-warn">Warning. </span>
      {children}
    </li>
  )
}

export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  block,
}: {
  label: string
  value: T
  onChange: (v: T) => void
  options: readonly { value: T; label: string }[]
  block?: boolean
}) {
  return (
    <SegmentedControl
      aria-label={label}
      value={value}
      onChange={onChange}
      items={options.map((o) => ({ id: o.value, label: o.label }))}
      className={block ? 'flex w-full [&>button]:flex-1' : undefined}
    />
  )
}

export function Stat({ label, value, tone = 'neutral', hint }: { label: string; value: string; tone?: Tone; hint?: string }) {
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2">
      <UiStat label={label} term value={value} tone={tone} sub={hint} />
    </div>
  )
}

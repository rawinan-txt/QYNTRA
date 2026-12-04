import type { ReactNode } from 'react'
import { Term } from './Term'

export type StatTone = 'neutral' | 'up' | 'down' | 'warn'
const TONE: Record<StatTone, string> = { neutral: 'text-text', up: 'text-up', down: 'text-down', warn: 'text-warn' }

interface StatProps {
  label: string
  /** Wrap the label in a glossary Term tooltip when the term is known. */
  term?: boolean
  value: ReactNode
  sub?: ReactNode
  tone?: StatTone
  className?: string
}

export function Stat({ label, term, value, sub, tone = 'neutral', className }: StatProps) {
  return (
    <div className={`min-w-0 ${className ?? ''}`}>
      <div className="text-[11px] uppercase tracking-wider text-muted">{term ? <Term label={label} /> : label}</div>
      <div className={`num mt-0.5 truncate text-[15px] font-semibold leading-6 ${TONE[tone]}`}>{value}</div>
      {sub && <div className="text-[11px] leading-4 text-faint">{sub}</div>}
    </div>
  )
}

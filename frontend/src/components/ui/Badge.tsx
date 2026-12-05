import type { ReactNode } from 'react'

export type BadgeTone = 'neutral' | 'primary' | 'info' | 'up' | 'down' | 'warn'

const TONE: Record<BadgeTone, string> = {
  neutral: 'border-line-strong text-muted',
  primary: 'border-primary/50 bg-primary/10 text-primary', // selection / brand only
  info: 'border-info/45 bg-info/10 text-info-soft', // pending, running, neutral information
  up: 'border-up/40 bg-up/10 text-up',
  down: 'border-down/40 bg-down/10 text-down-soft',
  warn: 'border-warn/40 bg-warn/10 text-warn',
}

export function Badge({ tone = 'neutral', children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 ${TONE[tone]} ${className ?? ''}`}>
      {children}
    </span>
  )
}

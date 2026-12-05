import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export type BannerTone = 'info' | 'warn' | 'danger'
const STYLE: Record<BannerTone, { box: string; icon: IconName; color: string }> = {
  info: { box: 'border-info/40 bg-info/10', icon: 'info', color: 'text-info-soft' },
  warn: { box: 'border-warn/40 bg-warn/10', icon: 'warning', color: 'text-warn' },
  danger: { box: 'border-down/50 bg-down/10', icon: 'danger', color: 'text-down-soft' },
}

/** Inline notice. danger => role=alert, others => role=note. */
export function Banner({ tone = 'info', title, children, actions, className }: { tone?: BannerTone; title?: ReactNode; children?: ReactNode; actions?: ReactNode; className?: string }) {
  const s = STYLE[tone]
  return (
    <div role={tone === 'danger' ? 'alert' : 'note'} className={`flex gap-2.5 rounded-md border px-3 py-2 text-xs leading-5 text-muted ${s.box} ${className ?? ''}`}>
      <Icon name={s.icon} size={16} className={`mt-0.5 ${s.color}`} />
      <div className="min-w-0 flex-1">
        {title && <div className={`font-medium ${s.color}`}>{title}</div>}
        {children && <div className="text-text/90">{children}</div>}
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </div>
  )
}

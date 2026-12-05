import type { ReactNode } from 'react'
import type { ApiError } from '../../api/client'
import { Button } from './Button'
import { Icon } from './Icon'

/** Pulsing placeholder for a loading panel. */
export function Skeleton({ label, className = 'h-24' }: { label: string; className?: string }) {
  return (
    <div className={`skeleton rounded-md ${className}`} role="status" aria-label={label}>
      <span className="sr-only">{label}</span>
    </div>
  )
}

/** Stack of skeleton rows for list/table loading. */
export function SkeletonRows({ label, rows = 3, rowClassName = 'h-14' }: { label: string; rows?: number; rowClassName?: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-2">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => <div key={i} className={`skeleton rounded-md ${rowClassName}`} />)}
    </div>
  )
}

/** "Nothing here yet" with an optional next action. */
export function EmptyState({ title, children, action, className }: { title?: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div role="status" className={`flex flex-col items-start gap-1 rounded-lg border border-dashed border-line-strong bg-surface/50 p-4 text-xs leading-5 text-muted ${className ?? ''}`}>
      {title && <div className="text-[13px] font-medium text-text">{title}</div>}
      {children && <div>{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

/** Error with the API error code and a Retry button; network errors explain how to start the backend. */
export function ErrorState({ error, title, onRetry, networkHint, className }: { error: ApiError; title?: string; onRetry?: () => void; networkHint?: string; className?: string }) {
  return (
    <div role="alert" className={`flex flex-col items-start gap-1 rounded-lg border border-down/50 bg-down/10 p-4 text-xs leading-5 text-muted ${className ?? ''}`}>
      <div className="flex items-center gap-2 text-[13px] font-medium text-text">
        <Icon name="danger" size={16} className="text-down" />
        {title ?? (error.isNetwork ? 'API unreachable' : 'Something went wrong')}
      </div>
      <p>
        {error.isNetwork ? (networkHint ?? 'Cannot reach the API server. Start the backend and retry.') : error.message}{' '}
        <span className="num text-down-soft">{error.code}</span>
      </p>
      {onRetry && <Button size="sm" icon="refresh" className="mt-2" onClick={onRetry}>Retry</Button>}
    </div>
  )
}

import type { ApiError } from '../../api/client'
import { Button } from '../ui/Button'
import { EmptyState as EmptyStateBase, ErrorState, Skeleton } from '../ui/Feedback'

/** Legacy state helpers used across the workspaces; thin wrappers over components/ui/Feedback. */
export function ChartSkeleton() {
  return (
    <div className="skeleton h-full w-full" role="status" aria-label="Loading chart data">
      <span className="sr-only">Loading…</span>
    </div>
  )
}

function Code({ children }: { children: string }) {
  return (
    <code className="num block overflow-x-auto whitespace-pre rounded-md border border-line bg-bg px-3 py-2 text-left text-xs text-text">
      {children}
    </code>
  )
}

export function ErrorPanel({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  let title = 'Something went wrong'
  let hint: React.ReactNode = null
  if (error.isNetwork) {
    title = 'API unreachable'
    hint = (
      <>
        <p className="text-muted">Start the backend:</p>
        <Code>cd backend && uv run uvicorn goldquant.api.main:app --port 8000</Code>
      </>
    )
  } else if (error.code === 'NO_DATA') {
    title = 'No data ingested yet'
    hint = (
      <>
        <p className="text-muted">Run ingestion to download XAU/USD history:</p>
        <Code>cd backend && uv run python -m goldquant.ingest --symbol XAUUSD --start 2023-01 --end now</Code>
      </>
    )
  }
  return (
    <div className="flex h-full items-center justify-center p-4">
      <div role="alert" className="flex w-full max-w-xl flex-col gap-3 rounded-lg border border-line bg-surface p-5 text-sm">
        <h2 className="text-[15px] font-semibold text-text">{title}</h2>
        <p className="text-muted">{error.message}</p>
        {hint}
        <div>
          <Button icon="refresh" onClick={onRetry}>Retry</Button>
        </div>
      </div>
    </div>
  )
}

/** Pulsing placeholder for a panel that is loading. */
export function LoadingBlock({ label, className = 'h-24' }: { label: string; className?: string }) {
  return <Skeleton label={label} className={className} />
}

/** Neutral "nothing here yet" message. */
export function EmptyState({ title, children }: { title?: string; children: React.ReactNode }) {
  return <EmptyStateBase title={title}>{children}</EmptyStateBase>
}

/** Compact inline error with the API error code and an optional Retry button. */
export function InlineError({
  error,
  title,
  networkHint,
  onRetry,
  children,
}: {
  error: ApiError
  title?: string
  networkHint?: string
  onRetry?: () => void
  children?: React.ReactNode
}) {
  return (
    <div>
      <ErrorState error={error} title={title} networkHint={networkHint} onRetry={onRetry} />
      {children}
    </div>
  )
}

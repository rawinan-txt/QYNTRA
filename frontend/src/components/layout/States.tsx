import type { ApiError } from '../../api/client'

export function ChartSkeleton() {
  return (
    <div className="skeleton h-full w-full" role="status" aria-label="Loading chart data">
      <span className="sr-only">Loading…</span>
    </div>
  )
}

function Code({ children }: { children: string }) {
  return (
    <code className="num block overflow-x-auto whitespace-pre rounded border border-line bg-bg px-3 py-2 text-left text-xs text-text">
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
      <div role="alert" className="flex w-full max-w-xl flex-col gap-3 rounded border border-line bg-surface p-5 text-sm">
        <h2 className="text-base font-medium text-text">{title}</h2>
        <p className="text-muted">{error.message}</p>
        {hint}
        <div>
          <button
            type="button"
            onClick={onRetry}
            className="rounded border border-gold/60 px-3 py-1.5 text-xs text-gold transition-colors hover:bg-gold/10"
          >
            Retry
          </button>
        </div>
      </div>
    </div>
  )
}

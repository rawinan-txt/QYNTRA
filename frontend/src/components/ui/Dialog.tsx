import { useId, useRef, type ReactNode } from 'react'
import { Button, IconButton } from './Button'
import { useFocusTrap } from './useFocusTrap'

interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  /** Disable Escape / backdrop close while an action is running. */
  busy?: boolean
}

/**
 * Accessible modal: role=dialog + aria-modal, labelled by its title, focus moves in on open and is trapped
 * (Tab / Shift+Tab cycle), Escape and backdrop click close it, focus returns to the opener on close.
 */
export function Dialog({ open, onClose, title, description, children, footer, busy }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const descId = useId()
  useFocusTrap(panel, open, onClose, busy, true)

  if (!open) return null
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/60" aria-hidden="true" onClick={() => !busy && onClose()} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className="gq-pop relative flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-lg border border-line-strong bg-surface shadow-pop sm:rounded-lg"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <h2 id={titleId} className="text-[15px] font-semibold leading-6 text-text">{title}</h2>
          <IconButton icon="close" label="Close dialog" size="sm" onClick={onClose} disabled={busy} />
        </div>
        <div className="min-h-0 overflow-y-auto px-4 py-3 text-[13px] leading-5 text-muted">
          {description && <p id={descId} className="text-text/90">{description}</p>}
          {children}
        </div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>}
      </div>
    </div>
  )
}

interface ConfirmProps {
  open: boolean
  title: string
  /** Plain-language consequence of confirming (what will be changed or lost). */
  consequence: ReactNode
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  busy?: boolean
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}

/** Confirmation with explicit consequence text. Cancel is focused first; danger uses the red button. */
export function ConfirmDialog({ open, title, consequence, confirmLabel, cancelLabel = 'Cancel', danger, busy, error, onConfirm, onCancel }: ConfirmProps) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      description={consequence}
      busy={busy}
      footer={
        <>
          <Button data-autofocus variant="secondary" onClick={onCancel} disabled={busy}>{cancelLabel}</Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      {error && <p role="alert" className="mt-2 text-xs text-down">{error}</p>}
    </Dialog>
  )
}

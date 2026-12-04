import { useEffect, useState } from 'react'

/** Two-step button: first click arms it, second click within 4 s confirms. */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  danger = false,
  disabled = false,
}: {
  label: string
  confirmLabel: string
  onConfirm: () => void | Promise<void>
  danger?: boolean
  disabled?: boolean
}) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])
  const base = 'rounded border px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40'
  const cls = armed
    ? 'border-down bg-down/20 text-down'
    : danger
      ? 'border-line text-muted hover:border-down/60 hover:text-down'
      : 'border-line text-muted hover:text-text'
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        if (!armed) return setArmed(true)
        setArmed(false)
        void onConfirm()
      }}
      className={`${base} ${cls}`}
    >
      {armed ? confirmLabel : label}
    </button>
  )
}

import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { Term } from './Term'

interface FieldProps {
  label: string
  /** Show the glossary tooltip next to the label when the label is a known term. */
  term?: boolean
  hint?: ReactNode
  error?: string | null
  required?: boolean
  className?: string
  /** Render-prop receiving ids/aria attributes to spread onto the control. */
  children: (a: { id: string; 'aria-describedby': string | undefined; 'aria-invalid': true | undefined; 'aria-required': true | undefined }) => ReactNode
}

/** Labelled form field with optional hint and error message wired through aria-describedby. */
export function Field({ label, term, hint, error, required, className, children }: FieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errId = `${id}-err`
  const describedBy = [error ? errId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className ?? ''}`}>
      <div className="flex items-center gap-1 text-xs text-muted">
        <label htmlFor={id}>{term ? <Term label={label} /> : label}</label>
        {required && <span className="text-down" aria-hidden="true">*</span>}
      </div>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, 'aria-required': required ? true : undefined })}
      {hint && !error && <p id={hintId} className="text-[11px] leading-4 text-faint">{hint}</p>}
      {error && <p id={errId} role="alert" className="text-[11px] leading-4 text-down">{error}</p>}
    </div>
  )
}

const CONTROL =
  'h-8 w-full min-w-0 rounded-md border border-line-strong bg-bg px-2.5 text-[13px] text-text placeholder:text-faint transition-colors hover:border-primary/60 focus-visible:border-primary disabled:cursor-not-allowed disabled:opacity-45 aria-[invalid=true]:border-down'

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${CONTROL} ${className ?? ''}`} {...rest} />
}

export function NumberInput({ className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return <input type="number" inputMode="decimal" className={`${CONTROL} num ${className ?? ''}`} {...rest} />
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${CONTROL} pr-7 ${className ?? ''}`} {...rest}>
      {children}
    </select>
  )
}

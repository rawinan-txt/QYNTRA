import { useId, type ReactNode } from 'react'
import { Input, NumberInput as UiNumberInput, Select as UiSelect } from '../../components/ui/Field'

/**
 * Compact form controls shared by the Terminal, Research and Paper forms. Thin adapters over components/ui/Field
 * (string-valued onChange, option lists) so every form uses the same control styling.
 */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted">{children}</h3>
}

export function ErrorText({ children }: { children?: string }) {
  if (!children) return null
  return (
    <p role="alert" className="text-[11px] leading-4 text-down">
      {children}
    </p>
  )
}

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: ReactNode
  error?: string
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-xs text-muted">{label}</span>
      {children}
      {hint && !error && <span className="text-[11px] leading-4 text-faint">{hint}</span>}
      <ErrorText>{error}</ErrorText>
    </label>
  )
}

interface NumberInputProps {
  value: string
  onChange: (v: string) => void
  min?: number
  max?: number
  step?: number
  placeholder?: string
  invalid?: boolean
  name: string
  disabled?: boolean
  'aria-label'?: string
}

export function NumberInput({ value, onChange, invalid, ...rest }: NumberInputProps) {
  return (
    <UiNumberInput
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  )
}

export function DateInput({
  label,
  value,
  onChange,
  error,
  name,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  error?: string
  name?: string
}) {
  return (
    <Field label={label} error={error}>
      <Input
        type="date"
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error || undefined}
        className="num"
      />
    </Field>
  )
}

export function Select({
  label,
  value,
  onChange,
  options,
  hint,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: readonly { value: string; label: string }[]
  hint?: ReactNode
}) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted">
        {label}
      </label>
      <UiSelect id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </UiSelect>
      {hint && <span className="text-[11px] leading-4 text-faint">{hint}</span>}
    </div>
  )
}

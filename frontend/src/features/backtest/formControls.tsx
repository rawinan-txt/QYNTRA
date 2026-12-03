import { useId } from 'react'

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="text-[10px] font-medium uppercase tracking-widest text-faint">{children}</h3>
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
  children,
}: {
  label: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="truncate text-muted">{label}</span>
      {children}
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
}

export function NumberInput({ value, onChange, min, max, step, placeholder, invalid, name }: NumberInputProps) {
  return (
    <input
      type="number"
      inputMode="decimal"
      name={name}
      value={value}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      aria-invalid={invalid || undefined}
      onChange={(e) => onChange(e.target.value)}
      className={`num w-full rounded border bg-bg px-2 py-1.5 text-text placeholder:text-faint ${
        invalid ? 'border-down/70' : 'border-line'
      }`}
    />
  )
}

export function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: readonly { value: string; label: string }[]
}) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="truncate text-muted">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded border border-line bg-bg px-2 py-1.5 text-text"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

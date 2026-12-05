import type { ButtonHTMLAttributes } from 'react'
import { Icon, type IconName } from './Icon'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold'
export type ButtonSize = 'sm' | 'md' | 'lg'

const VARIANT: Record<ButtonVariant, string> = {
  // Hover darkens (white text stays >= 4.5:1); #4F8CFF behind white text would be only 3.2:1.
  primary: 'border-primary-strong bg-primary-strong text-white hover:border-[#2459cf] hover:bg-[#2459cf]',
  secondary: 'border-line-strong bg-surface-2 text-text hover:border-primary/70 hover:bg-surface',
  ghost: 'border-transparent bg-transparent text-muted hover:bg-surface-2 hover:text-text',
  danger: 'border-down/60 bg-transparent text-down hover:bg-down/10',
  // Overview hero only. Dark ink on champagne gold (>= 9:1); hover brightens.
  gold: 'border-gold-hi/70 bg-gradient-to-b from-gold-hi to-gold text-[#1A1205] shadow-[0_8px_24px_-12px_rgb(212_175_95/0.8)] hover:from-[#F8E3AE] hover:to-[#DDBA6C]',
}
const SIZE: Record<ButtonSize, string> = {
  sm: 'h-7 gap-1.5 px-2.5 text-xs',
  md: 'h-8 gap-2 px-3 text-xs',
  lg: 'h-10 gap-2 px-4 text-sm',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Shows a spinner, sets aria-busy and blocks clicks. */
  loading?: boolean
  icon?: IconName
  /** Full-width block button. */
  block?: boolean
}

export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', block = false): string {
  return `inline-flex ${block ? 'w-full' : ''} select-none items-center justify-center whitespace-nowrap rounded-md border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${VARIANT[variant]} ${SIZE[size]}`
}

export function Spinner({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="spinner shrink-0">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function Button({ variant = 'secondary', size = 'md', loading, icon, block, disabled, className, children, type = 'button', onClick, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      onClick={loading ? undefined : onClick}
      className={`${buttonClass(variant, size, block)} ${loading ? 'cursor-progress' : ''} ${className ?? ''}`}
      {...rest}
    >
      {loading ? <Spinner /> : icon ? <Icon name={icon} size={size === 'lg' ? 18 : 14} /> : null}
      {children}
    </button>
  )
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: IconName
  /** Required accessible name (also used as tooltip). */
  label: string
  variant?: Exclude<ButtonVariant, 'primary'> | 'primary'
  size?: ButtonSize
  pressed?: boolean
}

const ICON_SIZE: Record<ButtonSize, string> = { sm: 'size-7', md: 'size-8', lg: 'size-10' }

export function IconButton({ icon, label, variant = 'ghost', size = 'md', pressed, className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={`inline-flex shrink-0 items-center justify-center rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${VARIANT[variant]} ${ICON_SIZE[size]} ${className ?? ''}`}
      {...rest}
    >
      <Icon name={icon} size={size === 'lg' ? 20 : 16} />
    </button>
  )
}

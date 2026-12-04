import type { CSSProperties, ReactNode } from 'react'

interface CardProps {
  title?: ReactNode
  /** Small text under the title. */
  subtitle?: ReactNode
  /** Right side of the header (buttons, badges). */
  actions?: ReactNode
  /** Heading level for the title (default h2). */
  as?: 'h2' | 'h3'
  className?: string
  bodyClassName?: string
  /** Remove body padding (tables, lists). */
  flush?: boolean
  children?: ReactNode
  'aria-label'?: string
  /** Inline style, e.g. motion stagger from lib/motion.ts. */
  style?: CSSProperties
}

/** Surface with an optional header. Subtle border, restrained shadow. */
export function Card({ title, subtitle, actions, as: H = 'h2', className, bodyClassName, flush, children, ...rest }: CardProps) {
  return (
    <section className={`min-w-0 rounded-lg border border-line bg-surface shadow-card ${className ?? ''}`} {...rest}>
      {(title || actions) && (
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-4 py-2">
          <div className="min-w-0">
            {title && <H className="text-[15px] font-semibold leading-5 text-text">{title}</H>}
            {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={`${flush ? '' : 'p-4'} ${bodyClassName ?? ''}`}>{children}</div>
    </section>
  )
}

/** Panel = Card alias for dense tool panels (identical styling, kept for readable call sites). */
export const Panel = Card

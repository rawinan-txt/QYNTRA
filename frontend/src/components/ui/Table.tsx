import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react'

/** Dense financial table: scrolls horizontally inside its wrapper, sticky header, numeric columns right-aligned. */
export function Table({ caption, className, children, maxHeight, ...rest }: { caption?: string; maxHeight?: string } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`min-w-0 overflow-auto ${className ?? ''}`} style={maxHeight ? { maxHeight } : undefined} tabIndex={0} role="region" aria-label={caption} {...rest}>
      <table className="w-full border-collapse text-xs">
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  )
}

export function Th({ numeric, className, ...rest }: { numeric?: boolean } & ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={`sticky top-0 z-10 whitespace-nowrap border-b border-line bg-surface px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-muted ${numeric ? 'text-right' : 'text-left'} ${className ?? ''}`}
      {...rest}
    />
  )
}

export function Td({ numeric, className, ...rest }: { numeric?: boolean } & TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={`border-b border-line/60 px-3 py-2 align-middle ${numeric ? 'num text-right' : 'text-left'} ${className ?? ''}`} {...rest} />
}

export function Tr({ className, ...rest }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={`hover:bg-surface-2/60 ${className ?? ''}`} {...rest} />
}

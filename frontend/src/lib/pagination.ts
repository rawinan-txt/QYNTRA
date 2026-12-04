export interface PageSlice<T> {
  rows: T[]
  page: number
  pages: number
  /** 1-based index of the first / last row shown (0 when empty). */
  from: number
  to: number
}

/** Slice `rows` into pages of `size`; the page number is clamped into range. Display helper only. */
export function paginate<T>(rows: readonly T[], page: number, size: number): PageSlice<T> {
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const p = Math.min(Math.max(0, Math.floor(page)), pages - 1)
  const start = p * size
  const slice = rows.slice(start, start + size)
  return { rows: slice, page: p, pages, from: slice.length ? start + 1 : 0, to: start + slice.length }
}

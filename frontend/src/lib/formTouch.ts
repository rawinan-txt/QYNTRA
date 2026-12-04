import type { FormErrors } from './backtestForm'

/**
 * Inline validation policy: an error is shown only for a field the user has touched (edited or left),
 * or for every field once a submit was attempted. Untouched pristine forms show no errors.
 */
export function visibleErrors(errors: FormErrors, touched: ReadonlySet<string>, submitted: boolean): FormErrors {
  if (submitted) return errors
  const out: FormErrors = {}
  for (const k of Object.keys(errors)) if (touched.has(k)) out[k] = errors[k]!
  return out
}

export function withTouched(touched: ReadonlySet<string>, key: string): ReadonlySet<string> {
  if (touched.has(key)) return touched
  return new Set(touched).add(key)
}

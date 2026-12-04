import { useEffect, useState } from 'react'
import { api } from '../../api/client'
import type { DatasetInfo } from '../../api/types'

/** Dataset metadata (coverage, price side, provider). Metadata only; no candles. */
export function useDatasetInfo(symbol = 'XAUUSD'): DatasetInfo | null {
  const [info, setInfo] = useState<DatasetInfo | null>(null)
  useEffect(() => {
    const ctrl = new AbortController()
    api
      .dataset(symbol, ctrl.signal)
      .then((d) => !ctrl.signal.aborted && setInfo(d))
      .catch(() => !ctrl.signal.aborted && setInfo(null))
    return () => ctrl.abort()
  }, [symbol])
  return info
}

/// <reference lib="webworker" />
/**
 * Dedicated worker for the decorative hero. WebGL context creation (which can take hundreds of ms while the GPU
 * process starts) and every frame happen here, never on the UI thread.
 */
import { createCoin, type CoinRenderer } from './coinGL'
import type { FromWorker, ToWorker } from './coreProtocol'

const scope = self as unknown as DedicatedWorkerGlobalScope
const post = (m: FromWorker) => scope.postMessage(m)
let core: CoinRenderer | null = null

scope.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data
  if (m.type === 'init') {
    const t0 = performance.now()
    core = createCoin(m.canvas, m.quality, () => { core = null; post({ type: 'failed' }) })
    if (!core) { post({ type: 'failed' }); return }
    core.resize(m.width, m.height, m.dpr)
    post({ type: 'ready', initMs: Math.round(performance.now() - t0) })
  } else if (m.type === 'resize') {
    core?.resize(m.width, m.height, m.dpr)
  } else if (m.type === 'animate') {
    if (!core) return
    if (m.on) core.start()
    else { core.stop(); core.renderStill() }
  } else if (m.type === 'pointer') {
    core?.pointer(m.x, m.y, m.inside)
  } else if (m.type === 'dispose') {
    core?.dispose()
    core = null
    scope.close()
  }
}

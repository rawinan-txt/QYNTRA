import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from './client'

// Test fixtures only; responses are hand-written, not market data.
function mockFetch(impl: (url: string, init?: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl)
  vi.stubGlobal('fetch', fn)
  return fn
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => vi.unstubAllGlobals())

describe('research endpoints', () => {
  const job = { id: 'rj_1', status: 'running' }
  it('GETs /research/config', async () => {
    const fn = mockFetch(async () => json({ objectives: [] }))
    expect(await api.researchConfig()).toEqual({ objectives: [] })
    expect(fn.mock.calls[0]![0]).toBe('/api/v1/research/config')
  })
  it('POSTs a job and unwraps { job }', async () => {
    const fn = mockFetch(async () => json({ job }, 202))
    const body = { kind: 'optimize', strategy_id: 'ema_cross' } as never
    expect(await api.startResearch(body)).toEqual(job)
    const [url, init] = fn.mock.calls[0]!
    expect(url).toBe('/api/v1/research/jobs')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(init?.body as string)).toEqual(body)
  })
  it('lists jobs and gets a job by encoded id', async () => {
    const fn = mockFetch(async (url) => json(url.endsWith('/jobs') ? { jobs: [job] } : { job }))
    expect(await api.researchJobs()).toEqual([job])
    expect(await api.researchJob('rj 1/x')).toEqual(job)
    expect(fn.mock.calls[1]![0]).toBe('/api/v1/research/jobs/rj%201%2Fx')
  })
  it('cancels with DELETE', async () => {
    const fn = mockFetch(async () => json({ job: { ...job, status: 'cancelled' } }))
    expect(await api.cancelResearch('rj_1')).toMatchObject({ status: 'cancelled' })
    const [url, init] = fn.mock.calls[0]!
    expect(url).toBe('/api/v1/research/jobs/rj_1')
    expect(init?.method).toBe('DELETE')
  })
  it.each([
    ['RESEARCH_BUSY', 409],
    ['JOB_NOT_FOUND', 404],
    ['GRID_TOO_LARGE', 400],
  ] as const)('maps %s', async (code, status) => {
    mockFetch(async () => json({ error: { code, message: `m ${code}` } }, status))
    const err = await api.researchJob('x').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ code, message: `m ${code}`, status })
  })
})

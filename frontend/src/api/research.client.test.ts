import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, reportHtmlUrl, reportMarkdownUrl } from './client'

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
  it('lists reports and unwraps { reports }', async () => {
    const fn = mockFetch(async () => json({ reports: [{ id: 'rj_184ee571', kind: 'optimize' }] }))
    expect(await api.researchReports()).toEqual([{ id: 'rj_184ee571', kind: 'optimize' }])
    expect(fn.mock.calls[0]![0]).toBe('/api/v1/research/reports')
  })
  it('returns an empty list when there are no reports', async () => {
    mockFetch(async () => json({ reports: [] }))
    expect(await api.researchReports()).toEqual([])
  })
  it('gets a report as a completed job with an encoded id', async () => {
    const fn = mockFetch(async () => json({ job: { ...job, status: 'completed' } }))
    expect(await api.researchReport('rj_1/x')).toMatchObject({ status: 'completed' })
    expect(fn.mock.calls[0]![0]).toBe('/api/v1/research/reports/rj_1%2Fx')
  })
  it('builds report URLs', () => {
    expect(reportHtmlUrl('rj_184ee571')).toBe('/api/v1/research/reports/rj_184ee571/html')
    expect(reportMarkdownUrl('rj_184ee571')).toBe('/api/v1/research/reports/rj_184ee571/markdown')
    expect(reportMarkdownUrl('rj_184ee571', true)).toBe('/api/v1/research/reports/rj_184ee571/markdown?download=1')
    expect(reportHtmlUrl('a b')).toBe('/api/v1/research/reports/a%20b/html')
  })
  it('maps REPORT_NOT_FOUND (404, e.g. before the backend supports reports)', async () => {
    mockFetch(async () => json({ error: { code: 'REPORT_NOT_FOUND', message: 'nope' } }, 404))
    const err = await api.researchReport('x').catch((e: unknown) => e)
    expect(err).toMatchObject({ code: 'REPORT_NOT_FOUND', status: 404 })
  })
  it('maps an unstructured 404 to UNKNOWN', async () => {
    mockFetch(async () => new Response('Not Found', { status: 404 }))
    const err = await api.researchReports().catch((e: unknown) => e)
    expect(err).toMatchObject({ code: 'UNKNOWN', status: 404 })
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

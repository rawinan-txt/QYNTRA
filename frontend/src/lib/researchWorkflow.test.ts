import { describe, expect, it } from 'vitest'
import { WORKFLOW_STEPS, workflowStates } from './researchWorkflow'

describe('workflowStates', () => {
  it('starts at Configure', () => {
    expect(workflowStates({ running: false, job: null })).toEqual(['current', 'todo', 'todo', 'todo', 'todo'])
  })
  it('is at Run while a job is active', () => {
    expect(workflowStates({ running: true, job: { status: 'running' } })).toEqual(['done', 'current', 'todo', 'todo', 'todo'])
  })
  it('is at Interpret once completed, with Save / Export still ahead', () => {
    const s = workflowStates({ running: false, job: { status: 'completed' } })
    expect(s).toEqual(['done', 'done', 'done', 'current', 'todo'])
    expect(s).toHaveLength(WORKFLOW_STEPS.length)
  })
  it('returns to Configure after failure or cancellation', () => {
    expect(workflowStates({ running: false, job: { status: 'failed' } })[0]).toBe('current')
    expect(workflowStates({ running: false, job: { status: 'cancelled' } })[0]).toBe('current')
  })
})

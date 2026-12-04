import type { Job } from '../api/types'

export const WORKFLOW_STEPS = ['Configure', 'Run', 'Compare', 'Interpret', 'Save / Export'] as const
export type WorkflowStepName = (typeof WORKFLOW_STEPS)[number]

export type StepState = 'done' | 'current' | 'todo'

export interface WorkflowInput {
  /** True while a job is being submitted or polled. */
  running: boolean
  job: Pick<Job, 'status'> | null
}

/**
 * State of each workflow step. Display only.
 * Idle: Configure is current. Running: Configure done, Run current.
 * Completed: Configure/Run/Compare done, Interpret current (conclusions come first), Save / Export reachable.
 * Failed or cancelled: back to Configure.
 */
export function workflowStates({ running, job }: WorkflowInput): StepState[] {
  const at = (current: number): StepState[] => WORKFLOW_STEPS.map((_, i) => (i < current ? 'done' : i === current ? 'current' : 'todo'))
  if (running) return at(1)
  if (job?.status === 'completed') return at(3)
  return at(0)
}

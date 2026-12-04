import { WORKFLOW_STEPS, type StepState } from '../../lib/researchWorkflow'
import { Icon } from '../../components/ui/Icon'

const HINT: Record<string, string> = {
  Configure: 'Choose the experiment and ranges',
  Run: 'The job runs locally',
  Compare: 'Train vs validation vs test',
  Interpret: 'Read the conclusions first',
  'Save / Export': 'Report links for this run',
}

/** Visible Configure → Run → Compare → Interpret → Save / Export workflow. Purely indicative; nothing is locked. */
export function Workflow({ states }: { states: readonly StepState[] }) {
  return (
    <ol aria-label="Research workflow" className="flex flex-wrap items-center gap-x-1 gap-y-1.5 text-xs">
      {WORKFLOW_STEPS.map((name, i) => {
        const st = states[i] ?? 'todo'
        return (
          <li key={name} className="flex items-center gap-1" aria-current={st === 'current' ? 'step' : undefined} title={HINT[name]}>
            <span
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
                st === 'current'
                  ? 'border-primary bg-primary/15 text-text'
                  : st === 'done'
                    ? 'border-line-strong text-muted'
                    : 'border-line text-faint'
              }`}
            >
              {st === 'done' ? (
                <Icon name="check" size={12} className="text-up" />
              ) : (
                <span className="num text-[11px]">{i + 1}</span>
              )}
              {name}
              <span className="sr-only">{st === 'done' ? ' (done)' : st === 'current' ? ' (current step)' : ' (not started)'}</span>
            </span>
            {i < WORKFLOW_STEPS.length - 1 && <Icon name="chevron-right" size={12} className="text-faint" />}
          </li>
        )
      })}
    </ol>
  )
}

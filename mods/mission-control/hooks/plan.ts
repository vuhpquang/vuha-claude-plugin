import type { PlanStep, PlanStatus } from '../types'

const STATUSES: readonly PlanStatus[] = ['pending', 'in_progress', 'done']

export const PLAN_TOOL_NAME = 'plan'

export const PLAN_TOOL_DESCRIPTION = [
  'Show the user your plan as a checklist of steps, in the Plan tab of their Mission Control pane.',
  'Call it before starting any task with 3 or more steps, then again every time a step starts or finishes:',
  'each call sends the WHOLE list (it replaces the previous one). Keep exactly one step in_progress while working,',
  'mark a step done as soon as it is finished, add steps you discover, and put a short note on a step when it',
  'turned out differently (skipped, failed, found something). Titles are short imperative phrases in the language',
  'the user writes in. Not for one-step tasks, pure questions, or the steps a skill lists (report those with the step tool).',
].join(' ')

export const PLAN_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    goal: { type: 'string', description: 'What the whole plan achieves, one short line.' },
    steps: {
      type: 'array',
      description: 'Every step of the plan, in order.',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          status: { type: 'string', enum: STATUSES },
          note: { type: 'string' },
        },
        required: ['title', 'status'],
      },
    },
  },
  required: ['steps'],
} as const

// Validates what the model sent; returns the steps or the reason they were refused.
export const parsePlan = (input: unknown): { goal: string | null; steps: PlanStep[] } | { error: string } => {
  if (typeof input !== 'object' || input === null) {
    return { error: 'input must be an object with a steps array' }
  }
  const { goal, steps } = input as { goal?: unknown; steps?: unknown }
  if (!Array.isArray(steps)) {
    return { error: 'steps must be an array' }
  }
  const parsed: PlanStep[] = []
  for (const [index, raw] of steps.entries()) {
    const step = raw as { title?: unknown; status?: unknown; note?: unknown }
    if (typeof step?.title !== 'string' || step.title.trim() === '') {
      return { error: `step ${index + 1} needs a title` }
    }
    if (!STATUSES.includes(step.status as PlanStatus)) {
      return { error: `step ${index + 1} has status "${String(step.status)}"; use pending, in_progress or done` }
    }
    parsed.push({
      title: step.title.trim(),
      status: step.status as PlanStatus,
      ...(typeof step.note === 'string' && step.note.trim() !== '' ? { note: step.note.trim() } : {}),
    })
  }

  return { goal: typeof goal === 'string' && goal.trim() !== '' ? goal.trim() : null, steps: parsed }
}

export const progress = (steps: readonly PlanStep[]) => {
  const done = steps.filter(step => step.status === 'done').length
  const current = steps.find(step => step.status === 'in_progress') ?? null

  return { done, total: steps.length, current, isFinished: steps.length > 0 && done === steps.length }
}

// What the model reads back: short, so a plan update costs little context.
export const summary = (steps: readonly PlanStep[]) => {
  const { done, total, current } = progress(steps)

  return `Plan updated: ${done}/${total} done${current === null ? '' : `, now: ${current.title}`}.`
}

import type { Status, Workflow, WorkflowAgent } from '../types'
import { clip, flat } from './format'

export const OTHER_PHASE = 'Other'

const literal = (source: string) => {
  const match = /^\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/.exec(source)

  return match?.[2]?.replace(/\\(.)/g, '$1')
}

// `meta` is a pure literal by the Workflow tool's own rule, so its name and its
// phases' titles can be read without running the script.
export const parseMeta = (script: string): { name: string; phases: string[] } => {
  const start = script.search(/export\s+const\s+meta\s*=/)
  if (start === -1) return { name: '', phases: [] }
  const body = script.slice(start)
  const nameAt = /\bname\s*:/.exec(body)
  const name = nameAt === null ? '' : (literal(body.slice(nameAt.index + nameAt[0].length)) ?? '')
  const open = /\bphases\s*:\s*\[/.exec(body)
  if (open === null) return { name, phases: [] }
  const phases: string[] = []
  let depth = 1
  let quote = ''
  const list = body.slice(open.index + open[0].length)
  for (let at = 0; at < list.length && depth > 0; at += 1) {
    const char = list[at] ?? ''
    if (quote !== '') {
      if (char === '\\') at += 1
      else if (char === quote) quote = ''
      continue
    }
    if (depth === 2) {
      const title = /^title\s*:/.exec(list.slice(at, at + 40))
      if (title !== null) phases.push(literal(list.slice(at + title[0].length)) ?? '')
    }
    if (char === "'" || char === '"' || char === '`') quote = char
    else if (char === '[' || char === '{') depth += 1
    else if (char === ']' || char === '}') depth -= 1
  }

  return { name, phases: phases.filter(one => one !== '') }
}

export const startWorkflow = (callId: string, name: string, script: string, now: number): Workflow => {
  const meta = parseMeta(script)

  return {
    id: callId,
    callId,
    name: meta.name || name || 'workflow',
    phases: meta.phases,
    status: 'running',
    startedAt: now,
    endedAt: 0,
    dir: '',
    agents: [],
  }
}

// The tool's answer names the run; its agents may have started before it came.
export const nameWorkflow = (run: Workflow, found: { id: string; name: string; dir: string; script: string }): Workflow => {
  const meta = parseMeta(found.script)
  const phases = [...new Set([...meta.phases, ...run.phases])]

  return {
    ...run,
    id: found.id || run.id,
    name: meta.name || found.name || run.name,
    dir: found.dir || run.dir,
    phases,
    agents: run.agents.map(one => (one.isInferred && !phases.includes(one.phase) ? { ...one, phase: phases[0] ?? one.phase } : one)),
  }
}

export const currentPhase = (run: Workflow) => run.agents.findLast(one => one.status === 'running')?.phase ?? run.agents.at(-1)?.phase ?? run.phases[0] ?? OTHER_PHASE

export const addWorkflowAgent = (run: Workflow, id: string, label: string, now: number): Workflow =>
  run.agents.some(one => one.id === id)
    ? run
    : {
        ...run,
        agents: [
          ...run.agents,
          { id, label: clip(flat(label), 60) || id, phase: currentPhase(run), status: 'running', startedAt: now, endedAt: 0, isInferred: true },
        ],
      }

type JournalRow = { type?: unknown; agentId?: unknown; label?: unknown; phase?: unknown }

// The run's journal names each agent's label and phase as it starts. The file is
// not a documented format: a row that does not read is passed over.
export const applyJournal = (run: Workflow, text: string, now: number): Workflow => {
  const agents = new Map(run.agents.map(one => [one.id, one]))
  const phases = [...run.phases]
  for (const raw of text.split('\n')) {
    if (raw.trim() === '') continue
    let row: JournalRow
    try {
      row = JSON.parse(raw) as JournalRow
    } catch {
      continue
    }
    if (typeof row?.agentId !== 'string') continue
    const known = agents.get(row.agentId)
    if (row.type === 'started') {
      const phase = typeof row.phase === 'string' && row.phase !== '' ? row.phase : (known?.phase ?? OTHER_PHASE)
      if (!phases.includes(phase)) phases.push(phase)
      const label = typeof row.label === 'string' && row.label !== '' ? clip(flat(row.label), 60) : (known?.label ?? row.agentId)
      agents.set(row.agentId, {
        ...(known ?? { id: row.agentId, status: 'running' as Status, startedAt: now, endedAt: 0 }),
        label,
        phase,
        isInferred: false,
      })
    } else if (row.type === 'result' && known !== undefined && known.status === 'running') {
      agents.set(row.agentId, { ...known, status: 'done', endedAt: now })
    }
  }

  return { ...run, phases, agents: [...agents.values()] }
}

export const endWorkflowAgent = (run: Workflow, id: string, hasFailed: boolean, now: number): Workflow => ({
  ...run,
  agents: run.agents.map(one => (one.id === id && one.status === 'running' ? { ...one, status: hasFailed ? 'failed' : 'done', endedAt: now } : one)),
})

export const endWorkflow = (run: Workflow, status: Status, now: number): Workflow =>
  run.status !== 'running'
    ? run
    : { ...run, status, endedAt: now, agents: run.agents.map(one => (one.status === 'running' ? { ...one, status, endedAt: now } : one)) }

export type PhaseStat = {
  name: string
  status: Status
  done: number
  total: number
  startedAt: number
  endedAt: number
  agents: WorkflowAgent[]
  isInferred: boolean
}

export const phaseStats = (run: Workflow): PhaseStat[] => {
  const extra = run.agents.map(one => one.phase).filter(name => !run.phases.includes(name))
  const names = [...run.phases, ...new Set(extra)]
  const last = names.findLastIndex(name => run.agents.some(one => one.phase === name))

  return names.map((name, index) => {
    const agents = run.agents.filter(one => one.phase === name)
    const done = agents.filter(one => one.status !== 'running').length
    const isRunning = agents.some(one => one.status === 'running')
    // Between two agents of a phase nothing runs: the last phase reached is still the current one.
    const status: Status = isRunning || (index === last && run.status === 'running') ? 'running' : agents.length > 0 || run.status === 'done' ? 'done' : 'pending'

    return {
      name,
      status,
      done,
      total: agents.length,
      startedAt: agents.length === 0 ? 0 : Math.min(...agents.map(one => one.startedAt)),
      endedAt: status === 'running' || agents.length === 0 ? 0 : Math.max(...agents.map(one => one.endedAt)),
      agents,
      isInferred: agents.some(one => one.isInferred),
    }
  })
}

import type { Agent } from '../types'
import { clip, duration, flat } from './format'

export const MAIN = 'main'

export const newAgent = (fields: Pick<Agent, 'id' | 'name' | 'type' | 'origin' | 'runId'>, now: number): Agent => ({
  ...fields,
  name: clip(flat(fields.name), 60) || fields.type || 'agent',
  status: 'running',
  startedAt: now,
  endedAt: 0,
  tokens: 0,
  lastTool: '',
  lastAt: now,
  isInShell: false,
  isWaiting: false,
  errorKey: '',
  errorCount: 0,
  permission: '',
  model: '',
  effort: '',
})

// Finished agents make room first; one that still runs is never dropped.
export const addAgent = (agents: readonly Agent[], agent: Agent, limit = 200): Agent[] => {
  const known = agents.find(one => one.id === agent.id)
  if (known !== undefined) {
    return agents.map(one => (one === known ? { ...one, status: 'running', endedAt: 0, lastAt: agent.lastAt, permission: '' } : one))
  }
  const all = [...agents, agent]
  let extra = all.length - limit

  return all.filter(one => {
    if (extra > 0 && one.status !== 'running') {
      extra -= 1

      return false
    }

    return true
  })
}

export const patchAgent = (agents: readonly Agent[], id: string, patch: (agent: Agent) => Agent): Agent[] =>
  agents.map(one => (one.id === id ? patch(one) : one))

export const endAgent = (agent: Agent, hasFailed: boolean, now: number): Agent => ({
  ...agent,
  status: hasFailed ? 'failed' : 'done',
  endedAt: now,
  lastAt: now,
  isInShell: false,
  isWaiting: false,
  permission: '',
  errorKey: '',
  errorCount: 0,
})

const SHELLS = new Set(['Bash', 'PowerShell'])
const WAITS = new Set(['Agent', 'Task', 'Workflow', 'AskUserQuestion', 'ExitPlanMode', 'TaskOutput', 'Monitor'])

// What the calls an agent has open say of its silence.
export const openCalls = (tools: Iterable<string>) => {
  const all = [...tools]

  return { isInShell: all.some(one => SHELLS.has(one)), isWaiting: all.some(one => WAITS.has(one)) }
}

export const callText = (tool: string, input: Record<string, unknown>) => {
  const detail = [input.command, input.file_path, input.notebook_path, input.pattern, input.description, input.skill, input.url, input.query].find(
    one => typeof one === 'string' && one !== '',
  )
  const name = tool.startsWith('mcp__') ? tool.split('__').slice(1).join(' ') : tool

  return clip(flat(detail === undefined ? name : `${name} ${mask(String(detail))}`), 100)
}

// A command line can carry a credential; the pane shows the command, not the secret.
export const mask = (text: string) =>
  text
    .replace(/\b(Bearer|Basic|token)\s+[\w.~+/=-]{8,}/gi, '$1 ***')
    .replace(/([\w-]*(?:token|secret|password|passwd|api[-_]?key)[\w-]*["']?\s*[=:]\s*["']?)[^\s"'&]+/gi, '$1***')
    .replace(/\b(glpat-|gh[pousr]_|sk-|xox[abps]-)[\w-]{6,}/g, '$1***')
    .replace(/(:\/\/[^\s/:@]+:)[^\s/@]+@/g, '$1***@')

type OpenCalls = ReturnType<typeof openCalls>

export const callStarted = (agent: Agent, text: string, open: OpenCalls, now: number): Agent => ({
  ...agent,
  ...open,
  lastTool: text,
  lastAt: now,
})

// The same tool failing with the same first line is one error repeating.
export const errorKeyOf = (tool: string, text: string) => `${tool}: ${clip(flat(text.split('\n').find(one => one.trim() !== '') ?? ''), 80)}`

export const callEnded = (agent: Agent, error: string, open: OpenCalls, now: number): Agent => ({
  ...agent,
  ...open,
  lastAt: now,
  errorKey: error,
  errorCount: error === '' ? 0 : error === agent.errorKey ? agent.errorCount + 1 : 1,
})

export type Limits = { stalledMs: number; stalledShellMs: number; retryCount: number }

export type Alert = { key: string; kind: 'Permission' | 'Stalled' | 'Retry loop'; agentId: string; text: string }

export const alertOf = (agent: Agent, now: number, limits: Limits): Alert | null => {
  if (agent.status !== 'running') return null
  const base = { agentId: agent.id }
  if (agent.permission !== '') {
    return { ...base, key: `permission:${agent.id}:${agent.permission}`, kind: 'Permission', text: `${agent.name}: ${agent.permission}` }
  }
  if (limits.retryCount > 0 && agent.errorCount >= limits.retryCount) {
    return { ...base, key: `retry:${agent.id}:${agent.errorKey}`, kind: 'Retry loop', text: `${agent.name}: cùng lỗi ${agent.errorCount} lần, ${agent.errorKey}` }
  }
  const limit = agent.isInShell ? limits.stalledShellMs : limits.stalledMs
  const last = agent.lastAt
  if (!agent.isWaiting && limit > 0 && now - last >= limit) {
    return { ...base, key: `stalled:${agent.id}:${last}`, kind: 'Stalled', text: `${agent.name}: ${duration(now - last)} không có output` }
  }

  return null
}

const ORDER = ['Permission', 'Retry loop', 'Stalled']

export const alertsOf = (agents: readonly Agent[], now: number, limits: Limits): Alert[] =>
  agents
    .map(one => alertOf(one, now, limits))
    .filter(one => one !== null)
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))

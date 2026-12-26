import type { Skill, Step } from '../types'
import { clip, flat } from './format'

const MAX_STEPS = 20

export const TOOL_NAME = 'step'

export const TOOL_DESCRIPTION = [
  'Call this at the start of every step of a skill you are following (a skill whose text lists numbered steps or a checklist),',
  'in the same response as the first tool call of that step, with the number the skill gives the step.',
  'Call it once more with status "done" when the last step ends. Starting a step marks the ones before it done.',
  "It moves the progress the user watches in their Mission Control pane; without it they cannot see which step you are on.",
  'Not for work outside a skill.',
].join(' ')

export const INPUT_SCHEMA = {
  type: 'object',
  properties: {
    step: { type: 'integer', minimum: 1, description: "The step's number in the skill, from 1." },
    status: { type: 'string', enum: ['start', 'done'], description: 'start (the default) or done.' },
    title: { type: 'string', description: 'A few words, when the skill does not number its steps.' },
    skill: { type: 'string', description: 'The skill, when more than one is in progress.' },
  },
  required: ['step'],
} as const

const clean = (title: string) =>
  clip(
    flat(
      title
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/[*_`]/g, '')
        .replace(/[:.]\s*$/, ''),
    ),
    80,
  )

const step = (title: string): Step => ({ title, status: 'pending', startedAt: 0, endedAt: 0, isInferred: false })

// A list item reads as a title up to its first bold run, colon or sentence.
const itemTitle = (text: string) => {
  const bold = /^\*\*(.+?)\*\*/.exec(text)
  if (bold?.[1] !== undefined) return clean(bold[1])

  return clean(text.split(/(?<=[^\d])[.:](?:\s|$)| [—–-] /)[0] ?? text)
}

// The steps a skill's text lists: numbered headings, else its longest numbered
// list, else its longest checklist. Code fences are examples, never steps.
export const parseSteps = (text: string): Step[] => {
  const headings: string[] = []
  const lists: string[][] = []
  const checks: string[][] = []
  let isFenced = false
  let list: string[] | null = null
  let check: string[] | null = null
  for (const raw of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(raw)) {
      isFenced = !isFenced
      continue
    }
    if (isFenced) continue
    const heading = /^#{2,4}\s+(?:(?:step|phase|bước)\s*)?(\d+)\s*[.):—–-]\s*(.+)$/i.exec(raw)
    if (heading?.[2] !== undefined && Number(heading[1]) === headings.length + 1) headings.push(clean(heading[2]))
    if (/^#/.test(raw)) {
      list = null
      check = null
      continue
    }
    const item = /^(\d+)[.)]\s+(.+)$/.exec(raw)
    if (item?.[2] !== undefined) {
      if (list === null || Number(item[1]) === 1) {
        list = []
        lists.push(list)
      }
      list.push(itemTitle(item[2]))
      continue
    }
    const box = /^[-*]\s+\[[ x]\]\s+(.+)$/i.exec(raw)
    if (box?.[1] !== undefined) {
      if (check === null) {
        check = []
        checks.push(check)
      }
      check.push(itemTitle(box[1]))
    }
  }
  const longest = (all: string[][]) => all.reduce<string[]>((best, one) => (one.length > best.length ? one : best), [])
  const titles = [headings, longest(lists), longest(checks)].find(one => one.length >= 2) ?? []

  return titles.filter(title => title !== '').slice(0, MAX_STEPS).map(step)
}

export const splitId = (id: string, plugin?: string) => {
  const at = id.indexOf(':')

  return at === -1 ? { set: plugin ?? '', name: id } : { set: id.slice(0, at), name: id.slice(at + 1) }
}

export const mentionedSkills = (text: string, id: string, plugin?: string): string[] => {
  const { set, name } = splitId(id, plugin)
  if (set === '') return []
  const found = text.matchAll(new RegExp(`\\b${set.replace(/[^\w-]/g, '')}:([a-z][a-z0-9-]*[a-z0-9])`, 'g'))

  return [...new Set([...found].map(match => match[1] ?? ''))].filter(one => one !== '' && one !== name).slice(0, 3)
}

const finish = (skill: Skill, now: number): Skill =>
  skill.status !== 'running'
    ? skill
    : {
        ...skill,
        status: 'done',
        endedAt: now,
        steps: skill.steps.map(one => (one.status === 'running' ? { ...one, status: 'done', endedAt: now, isInferred: true } : one)),
      }

export const finishSkills = (skills: readonly Skill[], now: number) => skills.map(one => finish(one, now))

// A skill has no end of its own: the next one loading ends it. The same skill
// loaded again while it runs is one run.
export const startSkill = (skills: readonly Skill[], id: string, text: string, now: number, plugin?: string): Skill[] => {
  if (skills.some(one => one.id === id && one.status === 'running')) return [...skills]
  const steps = parseSteps(text)
  const started: Skill = {
    id,
    ...splitId(id, plugin),
    status: 'running',
    startedAt: now,
    endedAt: 0,
    steps: steps.map((one, index) => (index === 0 ? { ...one, status: 'running', startedAt: now, isInferred: true } : one)),
    mentions: mentionedSkills(text, id, plugin),
  }

  return [...finishSkills(skills, now), started].slice(-20)
}

const inFolder = (folder: string, name: string) => [`${folder}/skills/${name}/SKILL.md`, `${folder}/commands/${name.replaceAll(':', '/')}.md`]

// The files a skill may be loaded from, in the order Claude Code prefers them.
// `installed` is the engine's own list of plugins, read as JSON.
export const skillPlaces = (id: string, roots: { cwd: string; home: string; config: string }, installed: unknown): string[] => {
  if (!/^[\w.:-]+$/.test(id) || id.includes('..')) return []
  const { set, name } = splitId(id)
  const plugins = (installed as { plugins?: Record<string, unknown> } | null)?.plugins ?? {}
  const folders = Object.entries(plugins).flatMap(([key, value]) =>
    set !== '' && key.split('@')[0] === set && Array.isArray(value)
      ? value.map((one: { installPath?: unknown } | null) => one?.installPath).filter(one => typeof one === 'string')
      : [],
  )
  const own = [`${roots.cwd}/.claude`, roots.config, `${roots.home}/.claude`].filter(one => one.startsWith('/'))

  return [...new Set([...folders.flatMap(one => inFolder(one, name)), ...own.flatMap(one => inFolder(one, id))])]
}

// The steps are read once the skill was seen to start.
export const fillSkill = (skills: readonly Skill[], id: string, text: string, plugin?: string): Skill[] => {
  const index = skills.findLastIndex(one => one.id === id)

  return skills.map((one, at) => {
    if (at !== index || one.steps.length > 0) return one
    const filled = startSkill([], id, text, one.startedAt, plugin)[0]

    return filled === undefined ? one : { ...one, steps: filled.steps, mentions: filled.mentions }
  })
}

// A skill the person typed: `/name rest`.
export const typedSkill = (text: string, known: readonly string[]) => {
  const name = /^\/([\w:-]+)(?:\s|$)/.exec(text)?.[1] ?? ''

  return known.includes(name) ? name : ''
}

export type StepReport = { step: number; status: 'start' | 'done'; title: string; skill: string }

export const parseReport = (input: unknown): StepReport | null => {
  const { step: number, status, title, skill } = (input ?? {}) as Record<string, unknown>
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 1 || number > 99) return null

  return {
    step: number,
    status: status === 'done' ? 'done' : 'start',
    title: typeof title === 'string' ? clean(title) : '',
    skill: typeof skill === 'string' ? skill : '',
  }
}

export const reportStep = (skills: readonly Skill[], report: StepReport, now: number): { skills: Skill[]; found: Skill | null } => {
  const named = skills.findLastIndex(one => report.skill !== '' && (one.id === report.skill || one.name === report.skill))
  const index = named !== -1 ? named : skills.findLastIndex(one => one.status === 'running')
  const target = skills[index === -1 ? skills.length - 1 : index]
  if (target === undefined) return { skills: [...skills], found: null }

  const steps = [...target.steps]
  while (steps.length < Math.min(report.step, MAX_STEPS)) steps.push(step(`Step ${steps.length + 1}`))
  const next = steps.map((one, at): Step => {
    const number = at + 1
    if (number < report.step) {
      if (one.status === 'done') return one

      // Never reported itself: a later step starting is what says it is over.
      return { ...one, status: 'done', endedAt: now, isInferred: one.status !== 'running' || one.isInferred }
    }
    if (number > report.step) return one
    const title = report.title !== '' && /^Step \d+$/.test(one.title) ? report.title : one.title

    return report.status === 'done'
      ? { ...one, title, status: 'done', startedAt: one.startedAt || now, endedAt: now, isInferred: false }
      : { ...one, title, status: 'running', startedAt: one.status === 'running' ? one.startedAt : now, endedAt: 0, isInferred: false }
  })
  const isOver = next.every(one => one.status === 'done')
  const found: Skill = { ...target, steps: next, status: isOver ? 'done' : 'running', endedAt: isOver ? now : 0 }

  return { skills: skills.map(one => (one === target ? found : one)), found }
}

export const stepOf = (skill: Skill) => {
  const done = skill.steps.filter(one => one.status === 'done').length
  const index = skill.steps.findIndex(one => one.status === 'running')

  return { done, total: skill.steps.length, index, current: skill.steps[index] ?? null }
}

// Whether Claude has said where it is; without that, only the skill itself is known to run.
export const hasReports = (skill: Skill) => skill.steps.some(one => one.status !== 'pending' && !one.isInferred)

export const countOf = (skill: Skill) => (hasReports(skill) ? `${stepOf(skill).done}/${skill.steps.length}` : `≈ ?/${skill.steps.length}`)

// The end of a turn ends a skill that never reported a step. A later report opens it again.
export const settleSkills = (skills: readonly Skill[], now: number): { skills: Skill[]; over: Skill[] } => {
  const isOver = (one: Skill) => one.status === 'running' && !hasReports(one)
  const over = skills.filter(isOver)

  return {
    over,
    skills: skills.map(one =>
      isOver(one) ? { ...one, status: 'done', endedAt: now, steps: one.steps.map(step => ({ ...step, status: 'pending', startedAt: 0 })) } : one,
    ),
  }
}

export type PipelineEntry = { skill: Skill | null; name: string; index: number }

// The skills run so far, then the ones the last skill of a set points to.
export const pipeline = (skills: readonly Skill[]): PipelineEntry[] => {
  const last = skills.at(-1)
  const ran = skills.map((skill, index) => ({ skill, name: skill.name, index }))
  const planned = (last?.mentions ?? [])
    .filter(name => !skills.some(one => one.name === name && one.set === last?.set))
    .map(name => ({ skill: null, name, index: -1 }))

  return [...ran, ...planned]
}

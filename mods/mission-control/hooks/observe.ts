import type { HookEvent, Session, View } from '../types'
import { clip } from './format'

export const EMPTY_SESSION: Session = { id: '', cwd: '', goal: '', turn: 0, turnStartedAt: 0, isWorking: false, hasReviewed: false, effort: null }

export const EMPTY_VIEW: View = { tab: 'overview', diagram: 'timeline', history: 'chat', open: '', message: -1, task: '', isDoneShown: false, isExpanded: false, workspace: 'repos', skills: 'skills', back: null, file: '', isSplit: false, page: 0, filter: '', visits: 0 }

export const shortPath = (path: string, cwd: string, home: string) => {
  if (cwd !== '' && path.startsWith(`${cwd}/`)) return path.slice(cwd.length + 1)

  return home !== '' && path.startsWith(`${home}/`) ? `~/${path.slice(home.length + 1)}` : path
}

// Where the instruction files of a session are: the person's, then each folder down to the project.
export const rulePlaces = (cwd: string, home: string, configRoot: string): { path: string; kind: string }[] => {
  const parts = cwd.split('/').filter(Boolean)
  const folders = parts.map((_, index) => `/${parts.slice(0, index + 1).join('/')}`).filter(one => one !== home && !home.startsWith(`${one}/`))
  const root = configRoot || `${home}/.claude`

  return [
    { path: `${root}/CLAUDE.md`, kind: 'User' },
    ...folders.flatMap(one => [
      { path: `${one}/CLAUDE.md`, kind: 'Project' },
      { path: `${one}/.claude/CLAUDE.md`, kind: 'Project' },
      { path: `${one}/CLAUDE.local.md`, kind: 'Local' },
    ]),
  ]
}

// A command by the script it runs; its arguments may hold anything.
export const commandName = (command: string) => {
  const words = command.replace(/["']/g, '').split(/\s+/).filter(Boolean)
  const script = words.find(one => /\.(sh|js|mjs|cjs|ts|py|rb)$/.test(one)) ?? words[0] ?? ''

  return clip(script.split('/').at(-1) ?? script, 40)
}

export const configuredHooks = (settings: unknown): Map<string, string[]> => {
  const out = new Map<string, string[]>()
  const hooks = (settings as { hooks?: unknown } | null)?.hooks
  if (typeof hooks !== 'object' || hooks === null) return out
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) continue
    const names = groups.flatMap((group: { hooks?: unknown } | null) =>
      Array.isArray(group?.hooks)
        ? group.hooks.map((one: { type?: string; command?: string } | null) => (typeof one?.command === 'string' ? commandName(one.command) : (one?.type ?? 'hook')))
        : [],
    )
    if (names.length > 0) out.set(event, [...new Set(names)])
  }

  return out
}

export const hooksOf = (found: ReadonlyMap<string, string[]>): HookEvent[] => [...found].map(([event, commands]) => ({ event, commands }))

// What the person typed: the engine's own reminders and notices are not a message.
export const promptText = (text: string) => {
  const words = text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim()
  const command = /<command-name>([^<]*)<\/command-name>/.exec(words)
  if (command !== null) return `${command[1] ?? ''} ${/<command-args>([\s\S]*?)<\/command-args>/.exec(words)?.[1] ?? ''}`.trim()

  return /^<[a-z][\w-]*[\s>]/.test(words) ? '' : words
}

export const isReview = (skill: string) => /(^|[:-])(code-review|review-code|review-pr)$/.test(skill)

import type { CatalogEntry } from '../types'
import { clip, flat } from './format'

export const DESCRIPTION_CHARS = 1500
export const RULE_CHARS = 4000
/** How much of a file is read, from its start. */
export const HEAD_LENGTH = 64 * 1024

// Control characters could move the terminal's cursor; line breaks stay.
export const plain = (text: string) => text.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').replace(/[^\P{C}\n]/gu, '')

export const clipText = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text)

// The `---` block atop a file: `key: value` lines, and `key: >` or `key: |`
// with indented lines under it, which are joined into one value.
export const frontmatter = (text: string): { meta: Record<string, string>; body: string } => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)
  if (match === null) return { meta: {}, body: text }
  const meta: Record<string, string> = {}
  let key = ''
  for (const raw of (match[1] ?? '').split(/\r?\n/)) {
    const top = /^([\w-]+):\s*(.*)$/.exec(raw)
    if (top?.[1] !== undefined) {
      key = top[1]
      const value = (top[2] ?? '').trim()
      meta[key] = /^[>|][-+]?$/.test(value) ? '' : value.replace(/^(["'])(.*)\1$/, '$2')
    } else if (key !== '' && /^\s+\S/.test(raw)) {
      meta[key] = `${meta[key] ?? ''} ${raw.trim()}`.trim()
    }
  }

  return { meta, body: text.slice(match[0].length) }
}

// A file's entry. A skill or command goes by its file's name, as Claude Code
// runs it; an agent by the name its front matter gives.
export const entryOf = (text: string, file: string, set: string, path: string, kind: 'skill' | 'agent'): CatalogEntry | null => {
  const { meta } = frontmatter(text)
  const name = clip(flat((kind === 'agent' && meta.name) || file), 80)
  if (name === '') return null

  return {
    id: set === '' ? name : `${set}:${name}`,
    name,
    set,
    description: clip(flat(meta.description ?? ''), DESCRIPTION_CHARS),
    path,
    ...(kind === 'agent' && meta.model ? { model: clip(flat(meta.model), 40) } : {}),
  }
}

// The folders of the plugins Claude Code has installed and turned on, each with
// its plugin's name. With no word on which are on, all of them.
export const installedFolders = (installed: unknown, enabled?: unknown): { set: string; path: string }[] => {
  const plugins = (installed as { plugins?: Record<string, unknown> } | null)?.plugins ?? {}
  const isOn = (key: string) => typeof enabled !== 'object' || enabled === null || Boolean((enabled as Record<string, unknown>)[key])

  return Object.entries(plugins).flatMap(([key, value]) =>
    Array.isArray(value) && isOn(key)
      ? value.flatMap((one: { installPath?: unknown } | null) => {
          const path = one?.installPath

          return typeof path === 'string' ? [{ set: key.split('@')[0] ?? '', path }] : []
        })
      : [],
  )
}

import type { CatalogEntry } from '../types'
import { clip, flat } from './format'

export const DESCRIPTION_CHARS = 400
export const RULE_CHARS = 4000
/** Largest file read whole for a rule, and for a skill's front matter. */
export const RULE_FILE_BYTES = 256 * 1024
export const CATALOG_FILE_BYTES = 64 * 1024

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

// A file's entry; the file name stands in when its front matter has no name.
export const entryOf = (text: string, fallback: string, set: string, path: string): CatalogEntry | null => {
  const { meta } = frontmatter(text)
  const name = clip(flat(meta.name || fallback), 80)
  if (name === '') return null

  return {
    id: set === '' ? name : `${set}:${name}`,
    name,
    set,
    description: clip(flat(meta.description ?? ''), DESCRIPTION_CHARS),
    path,
  }
}

// The folders of the plugins Claude Code has installed, each with its plugin's name.
export const installedFolders = (installed: unknown): { set: string; path: string }[] => {
  const plugins = (installed as { plugins?: Record<string, unknown> } | null)?.plugins ?? {}

  return Object.entries(plugins).flatMap(([key, value]) =>
    Array.isArray(value)
      ? value.flatMap((one: { installPath?: unknown } | null) => {
          const path = one?.installPath

          return typeof path === 'string' ? [{ set: key.split('@')[0] ?? '', path }] : []
        })
      : [],
  )
}

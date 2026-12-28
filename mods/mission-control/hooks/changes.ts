import type { FileChange } from '../types'
import type { Tone } from './format'

// `git status --porcelain=v1 -z`: a rename's entry is followed by its old path.
export const parseChanges = (stdout: string): { path: string; status: string }[] => {
  const parts = stdout.split('\0').filter(one => one !== '')
  const found: { path: string; status: string }[] = []
  for (let at = 0; at < parts.length; at += 1) {
    const part = parts[at] ?? ''
    const status = part.slice(0, 2)
    found.push({ path: part.slice(3), status })
    if (/[RC]/.test(status)) at += 1
  }

  return found
}

type Lines = { added: number; removed: number }

// `git diff --numstat -z`: `added removed path`, `-` for a binary file; a rename
// leaves the path empty and puts the old and the new one after it.
export const parseNumstat = (stdout: string): Map<string, Lines> => {
  const found = new Map<string, Lines>()
  const parts = stdout.split('\0')
  for (let at = 0; at < parts.length; at += 1) {
    const match = /^(-|\d+)\t(-|\d+)\t([\s\S]*)$/.exec(parts[at] ?? '')
    if (match === null) continue
    let path = match[3] ?? ''
    if (path === '') {
      path = parts[at + 2] ?? ''
      at += 2
    }
    found.set(path, { added: Number(match[1]) || 0, removed: Number(match[2]) || 0 })
  }

  return found
}

export const isUntracked = (status: string) => status === '??'

export const mergeChanges = (entries: readonly { path: string; status: string }[], stats: ReadonlyMap<string, Lines>, fresh: ReadonlyMap<string, number>): FileChange[] =>
  entries
    .map(({ path, status }) => ({ path, status, added: stats.get(path)?.added ?? fresh.get(path) ?? 0, removed: stats.get(path)?.removed ?? 0 }))
    .sort((a, b) => a.path.localeCompare(b.path))

// One letter for what happened to the file, staged or not.
export const letterOf = (status: string) => (isUntracked(status) ? 'U' : (status.trim()[0] ?? '?'))

export const LETTER_TONE: Record<string, Tone> = { M: 'warn', A: 'ok', U: 'ok', D: 'bad', R: 'info', C: 'info' }

export const countLines = (text: string) => (text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0))

// The path goes in as a quoted string, its line breaks escaped: a name is data, not words to Claude.
export const fillTarget = (prompt: string, file: string) => prompt.replaceAll('{target}', () => (file === '' ? 'the uncommitted changes' : `the uncommitted changes in the file ${JSON.stringify(file)}`))

// A repository names its own files and agents. One that could read as a sentence
// is put in the prompt box for the person to see; only a plain one is sent at once.
export const isPlainPath = (path: string) => /^[\p{L}\p{M}\p{N}_./@+()[\]~#,=$-]{0,300}$/u.test(path)
export const isPlainName = (name: string) => name.length <= 120 && /^[\w.-]+(?::[\w.-]+)*$/.test(name)

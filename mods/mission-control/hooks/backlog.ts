// Reads a project's backlog: the task files of Backlog.md (backlog/tasks/*.md),
// else a checklist in one BACKLOG.md or TODO.md. Nothing here writes.
import type { Backlog, Task } from '../types'
import { clip, flat, hasControl } from './format'

export const EMPTY_BACKLOG: Backlog = { source: '', statuses: [], tasks: [], total: 0 }

export const DEFAULT_STATUSES = ['To Do', 'In Progress', 'Done']

export const CHECKLISTS = ['BACKLOG.md', 'backlog.md', 'TODO.md']

export const MAX_TASKS = 300

const PRIORITY = ['high', 'medium', 'low']

const unquote = (value: string) => {
  const text = value.trim()
  const quoted = /^(["'])([\s\S]*)\1$/.exec(text)
  if (quoted === null) return text

  return quoted[1] === '"' ? (quoted[2] ?? '').replace(/\\(["\\])/g, '$1') : (quoted[2] ?? '').replaceAll("''", "'")
}

// The top-level keys of a task's front matter or a config: a word, a folded
// text, or a list, inline or one to a line. Deeper values are passed over.
export const parseYaml = (text: string): Map<string, string | string[]> => {
  const out = new Map<string, string | string[]>()
  const lines = text.split(/\r?\n/)
  for (let at = 0; at < lines.length; at += 1) {
    const match = /^([\w-]+):(?:\s+(.*))?$/.exec(lines[at] ?? '')
    if (match?.[1] === undefined) continue
    const value = (match[2] ?? '').trim()
    const inner: string[] = []
    while (at + 1 < lines.length && /^(\s+\S|\s*$|-\s)/.test(lines[at + 1] ?? '')) {
      at += 1
      inner.push((lines[at] ?? '').trim())
    }
    if (/^\[.*\]$/.test(value)) {
      const items = value.slice(1, -1).match(/\s*(?:"(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^,]+)/g) ?? []
      out.set(match[1], items.map(unquote).filter(one => one !== ''))
    } else if (/^[>|][+-]?$/.test(value)) out.set(match[1], inner.filter(Boolean).join(' '))
    else if (value === '' && inner.some(one => one.startsWith('- '))) out.set(match[1], inner.filter(one => one.startsWith('- ')).map(one => unquote(one.slice(2))))
    else out.set(match[1], unquote([value, ...inner].join(' ')))
  }

  return out
}

const word = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '')

const checks = (text: string) =>
  text.split(/\r?\n/).flatMap(raw => {
    const match = /^\s*[-*]\s+\[([ xX])\]\s+(.+)$/.exec(raw)

    return match?.[2] === undefined ? [] : [{ text: clip(flat(match[2].replace(/^#\d+\s+/, '')), 300), isDone: match[1] !== ' ' }]
  })

const MAX_BODY = 64 * 1024

// Without the tool's own comment marks; one left open runs to the end.
const withoutComments = (text: string) => {
  let out = ''
  let at = 0
  for (;;) {
    const open = text.indexOf('<!--', at)
    if (open < 0) return out + text.slice(at)
    out += text.slice(at, open)
    const close = text.indexOf('-->', open + 4)
    if (close < 0) return out
    at = close + 3
  }
}

// The words under one `## heading`.
const part = (parts: readonly string[], heading: RegExp) => {
  const found = parts.find(one => heading.test(one))

  return found === undefined || !found.includes('\n') ? '' : found.slice(found.indexOf('\n') + 1).trim()
}

const ID = /^[A-Za-z][\w-]*-\d+(?:\.\d+)*$/

export const parseTask = (path: string, text: string): Task | null => {
  const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$/.exec(text)
  if (match?.[1] === undefined) return null
  const keys = parseYaml(match[1])
  const id = word(keys.get('id'))
  const title = flat(word(keys.get('title')))
  if (id.length > 40 || !ID.test(id) || title === '' || hasControl(path)) return null
  const parts = withoutComments((match[2] ?? '').slice(0, MAX_BODY)).split(/^##\s+/m)
  const ordinal = Number(word(keys.get('ordinal')) || NaN)

  return {
    id: id.toUpperCase(),
    title: clip(title, 200),
    status: clip(flat(word(keys.get('status'))), 40) || (DEFAULT_STATUSES[0] ?? ''),
    priority: PRIORITY.find(one => one === word(keys.get('priority')).toLowerCase()) ?? '',
    ordinal: Number.isFinite(ordinal) ? ordinal : null,
    description: part(parts, /^description/i).slice(0, 1500),
    checks: checks(part(parts, /^acceptance criteria/i)).slice(0, 30),
    path,
  }
}

// `- [ ] item` lines of one file, outside code blocks; the path names the line.
export const parseChecklist = (path: string, text: string): Task[] => {
  const out: Task[] = []
  let fence = ''
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const mark = /^(```|~~~)/.exec(raw)?.[1] ?? ''
    if (mark !== '' && (fence === '' || fence === mark)) fence = fence === '' ? mark : ''
    const one = fence === '' ? checks(raw)[0] : undefined
    if (one === undefined) continue
    out.push({
      id: `#${out.length + 1}`,
      title: clip(one.text, 200),
      status: one.isDone ? 'Done' : 'To Do',
      priority: '',
      ordinal: out.length,
      description: '',
      checks: [],
      path: `${path}:${index + 1}`,
    })
  }

  return out
}

export const parseConfig = (text: string) => {
  const keys = parseYaml(text)
  const listed = keys.get('statuses')
  const statuses = Array.isArray(listed) ? listed.slice(0, 20).map(one => clip(flat(one), 40)).filter(one => one !== '') : []
  const folder = word(keys.get('backlog_directory')).replace(/^\.\//, '').replace(/\/+$/, '')

  return {
    statuses: statuses.length > 0 ? statuses : DEFAULT_STATUSES,
    // A plain path inside the project; its name goes into a prompt.
    folder: folder.length <= 100 && /^[\w.-]+(?:\/[\w.-]+)*$/.test(folder) && !folder.split('/').includes('..') ? folder : '',
  }
}

const number = (id: string) => (/\d+(?:\.\d+)*/.exec(id)?.[0] ?? '').split('.').map(Number)

export const compareIds = (a: string, b: string) => {
  const [left, right] = [number(a), number(b)]
  for (let at = 0; at < Math.max(left.length, right.length); at += 1) {
    const diff = (left[at] ?? -1) - (right[at] ?? -1)
    if (diff !== 0) return diff
  }

  return 0
}

const rank = (task: Task) => (PRIORITY.includes(task.priority) ? PRIORITY.indexOf(task.priority) : 1.5)

export type Column = { status: string; kind: 'open' | 'active' | 'done'; tasks: Task[] }

// The board's columns: what is being worked on, then what waits, then what is
// done. The first status is the waiting one and the last the finished one.
export const columnsOf = ({ statuses, tasks }: Backlog): Column[] => {
  const names = statuses.length > 0 ? statuses : DEFAULT_STATUSES
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
  const extra = [...new Set(tasks.map(one => one.status))].filter(one => !names.some(name => same(name, one)))
  const kindOf = (index: number): Column['kind'] => (index === 0 ? 'open' : index === names.length - 1 ? 'done' : 'active')
  const all: Column[] = [
    ...names.map((status, index) => ({ status, kind: kindOf(index) })),
    ...extra.map(status => ({ status, kind: 'active' as const })),
  ].map(one => ({
    ...one,
    tasks: tasks
      .filter(task => same(task.status, one.status))
      .sort((a, b) => rank(a) - rank(b) || (a.ordinal ?? Infinity) - (b.ordinal ?? Infinity) || compareIds(a.id, b.id)),
  }))
  const order = ['active', 'open', 'done']

  return all.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
}

// Names the task by its checked id and folder, or its line in a checklist: the
// title and the file's name are the repository's words, not the person's.
export const startPrompt = ({ id, path }: Task) => {
  const place = id.startsWith('#') ? path : `${path.slice(0, path.lastIndexOf('/'))}/`

  return `Làm task ${id} trong ${place}. Đọc task đó trước, chuyển trạng thái sang đang làm, xong thì đánh dấu hoàn thành.`
}

export const addPrompt = ({ source }: Backlog) =>
  source === ''
    ? 'Tạo backlog cho project này theo định dạng của Backlog.md (backlog/config.yml, backlog/tasks), task đầu tiên: '
    : source.endsWith('.md')
      ? `Thêm vào ${source} một mục "- [ ]": `
      : `Thêm một task vào ${source}, đúng định dạng các file đang có: `

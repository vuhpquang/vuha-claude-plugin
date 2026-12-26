// Reads a project's backlog: the task files of Backlog.md (backlog/tasks/*.md),
// else a checklist in one BACKLOG.md or TODO.md. Nothing here writes.
import type { Backlog, Task } from '../types'
import { clip, flat } from './format'

export const EMPTY_BACKLOG: Backlog = { source: '', statuses: [], tasks: [], total: 0 }

export const DEFAULT_STATUSES = ['To Do', 'In Progress', 'Done']

export const CHECKLISTS = ['BACKLOG.md', 'backlog.md', 'TODO.md']

export const MAX_TASKS = 300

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

// The words under one `## heading`, without the tool's own comment marks.
const part = (body: string, heading: RegExp) => {
  const found = body.replace(/<!--[\s\S]*?-->/g, '').split(/^##\s+/m).find(one => heading.test(one))

  return found === undefined ? '' : found.slice(found.indexOf('\n') + 1).trim()
}

export const parseTask = (path: string, text: string): Task | null => {
  const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$/.exec(text)
  if (match?.[1] === undefined) return null
  const keys = parseYaml(match[1])
  const id = word(keys.get('id'))
  const title = flat(word(keys.get('title')))
  if (id === '' || title === '') return null
  const body = match[2] ?? ''
  const ordinal = Number(word(keys.get('ordinal')) || NaN)

  return {
    id: id.toUpperCase(),
    title: clip(title, 200),
    status: word(keys.get('status')) || (DEFAULT_STATUSES[0] ?? ''),
    priority: word(keys.get('priority')).toLowerCase(),
    ordinal: Number.isFinite(ordinal) ? ordinal : null,
    description: part(body, /^description/i).slice(0, 1500),
    checks: checks(part(body, /^acceptance criteria/i)).slice(0, 30),
    path,
  }
}

// `- [ ] item` lines of one file: a box is done or not, the open ones in file order.
export const parseChecklist = (path: string, text: string): Task[] =>
  checks(text.replace(/^(```|~~~)[\s\S]*?^\1/gm, '')).map((one, index) => ({
    id: `#${index + 1}`,
    title: clip(one.text, 200),
    status: one.isDone ? 'Done' : 'To Do',
    priority: '',
    ordinal: index,
    description: '',
    checks: [],
    path,
  }))

export const parseConfig = (text: string) => {
  const keys = parseYaml(text)
  const statuses = keys.get('statuses')
  const folder = word(keys.get('backlog_directory')).replace(/^\.\//, '').replace(/\/+$/, '')

  return {
    statuses: Array.isArray(statuses) && statuses.length > 0 ? statuses : DEFAULT_STATUSES,
    // A folder outside the project is not this project's backlog.
    folder: folder.startsWith('/') || folder.split('/').includes('..') ? '' : folder,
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

const PRIORITY = ['high', 'medium', 'low']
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

export const startPrompt = (task: Task) =>
  `Làm task ${task.id} "${task.title}" trong ${task.path}. Đọc file đó trước, chuyển trạng thái sang đang làm, xong thì đánh dấu hoàn thành.`

export const addPrompt = ({ source }: Backlog) =>
  source === ''
    ? 'Tạo backlog cho project này theo định dạng của Backlog.md (backlog/config.yml, backlog/tasks), task đầu tiên: '
    : source.endsWith('.md')
      ? `Thêm vào ${source} một mục "- [ ]": `
      : `Thêm một task vào ${source}, đúng định dạng các file đang có: `

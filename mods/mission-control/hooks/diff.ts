// A file's diff, read into rows once, then drawn a page at a time.
import { bare, foldSegs, pad, seg, segsWidth } from './format'
import type { Seg } from './format'

export type DiffRow =
  | { kind: 'hunk'; text: string }
  | { kind: 'context'; oldNo: number; newNo: number; text: string }
  | { kind: 'remove'; oldNo: number; text: string; pair?: string }
  | { kind: 'add'; newNo: number; text: string; pair?: string }

type Side = { no: number; text: string; kind: 'context' | 'remove' | 'add'; pair?: string }

export type SplitRow = { kind: 'hunk'; text: string } | { kind: 'line'; left: Side | null; right: Side | null }

const MAX_LINE = 1000

// The surface takes no control character but a line's end.
const clean = (text: string) => bare(text.replaceAll('\t', '  ')).slice(0, MAX_LINE)

export const parseDiff = (diff: string): DiffRow[] => {
  const rows: DiffRow[] = []
  let oldNo = 0
  let newNo = 0
  let isInside = false
  let removes: Extract<DiffRow, { kind: 'remove' }>[] = []
  let adds: Extract<DiffRow, { kind: 'add' }>[] = []
  // The first line removed goes with the first one added, for what changed in it.
  const settle = () => {
    removes.forEach((one, at) => {
      const other = adds[at]
      if (other === undefined) return
      one.pair = other.text
      other.pair = one.text
    })
    removes = []
    adds = []
  }
  for (const raw of diff.split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/.exec(raw)
    if (hunk !== null) {
      settle()
      oldNo = Number(hunk[1])
      newNo = Number(hunk[2])
      isInside = true
      rows.push({ kind: 'hunk', text: clean(hunk[3] ?? '').trim() })
    } else if (!isInside) continue
    else if (raw.startsWith('-')) {
      if (adds.length > 0) settle()
      const row = { kind: 'remove' as const, oldNo: oldNo++, text: clean(raw.slice(1)) }
      removes.push(row)
      rows.push(row)
    } else if (raw.startsWith('+')) {
      const row = { kind: 'add' as const, newNo: newNo++, text: clean(raw.slice(1)) }
      adds.push(row)
      rows.push(row)
    } else if (raw.startsWith(' ')) {
      settle()
      rows.push({ kind: 'context', oldNo: oldNo++, newNo: newNo++, text: clean(raw.slice(1)) })
    }
  }
  settle()

  return rows
}

// One drawing holds only so much: a page ends at so many rows or characters.
export const pagesOf = (rows: readonly DiffRow[], most: number, characters = 40000): DiffRow[][] => {
  const pages: DiffRow[][] = []
  let used = 0
  for (const row of rows) {
    const last = pages.at(-1)
    if (last === undefined || last.length >= most || used + row.text.length > characters) {
      pages.push([row])
      used = row.text.length
    } else {
      last.push(row)
      used += row.text.length
    }
  }

  return pages
}

// The rows as a diff again, each hunk's head counted anew: a page may start mid-hunk.
export const sourceOf = (rows: readonly DiffRow[]): string => {
  const hunks: { title: string; rows: Exclude<DiffRow, { kind: 'hunk' }>[] }[] = []
  for (const row of rows) {
    if (row.kind === 'hunk') hunks.push({ title: row.text, rows: [] })
    else if (hunks.length === 0) hunks.push({ title: '', rows: [row] })
    else hunks.at(-1)?.rows.push(row)
  }

  return hunks
    .filter(one => one.rows.length > 0)
    .map(({ title, rows: lines }) => {
      const olds = lines.flatMap(one => (one.kind === 'add' ? [] : [one.oldNo]))
      const news = lines.flatMap(one => (one.kind === 'remove' ? [] : [one.newNo]))
      const sign = { context: ' ', remove: '-', add: '+' } as const

      return [`@@ -${olds[0] ?? 0},${olds.length} +${news[0] ?? 0},${news.length} @@${title === '' ? '' : ` ${title}`}`, ...lines.map(one => `${sign[one.kind]}${one.text}`)].join('\n')
    })
    .join('\n')
}

// Context stands on both sides; lines removed stand beside those that replaced them.
export const toSplit = (rows: readonly DiffRow[]): SplitRow[] => {
  const out: SplitRow[] = []
  let left: Side[] = []
  let right: Side[] = []
  const settle = () => {
    for (let at = 0; at < Math.max(left.length, right.length); at += 1) out.push({ kind: 'line', left: left[at] ?? null, right: right[at] ?? null })
    left = []
    right = []
  }
  for (const row of rows) {
    if (row.kind === 'remove') {
      if (right.length > 0) settle()
      left.push({ no: row.oldNo, text: row.text, kind: 'remove', pair: row.pair })
    } else if (row.kind === 'add') right.push({ no: row.newNo, text: row.text, kind: 'add', pair: row.pair })
    else {
      settle()
      out.push(row.kind === 'hunk' ? row : { kind: 'line', left: { no: row.oldNo, text: row.text, kind: 'context' }, right: { no: row.newNo, text: row.text, kind: 'context' } })
    }
  }
  settle()

  return out
}

// What changed between a line and its pair: all between their common start and end.
export const changedPart = (text: string, pair: string | undefined): { text: string; isChanged: boolean }[] => {
  if (pair === undefined || pair === text) return [{ text, isChanged: false }]
  const most = Math.min(text.length, pair.length)
  let start = 0
  while (start < most && text[start] === pair[start]) start += 1
  let end = 0
  while (end < most - start && text[text.length - 1 - end] === pair[pair.length - 1 - end]) end += 1
  // Next to nothing in common: the whole line is the change.
  if (start + end < 3) return [{ text, isChanged: false }]

  return [
    { text: text.slice(0, start), isChanged: false },
    { text: text.slice(start, text.length - end), isChanged: true },
    { text: text.slice(text.length - end), isChanged: false },
  ].filter(one => one.text !== '')
}

const FILL = { context: undefined, add: 'diffAdded', remove: 'diffRemoved' } as const
const WORD = { context: undefined, add: 'diffAddedWord', remove: 'diffRemovedWord' } as const
const SIGN = { context: ' ', add: '+', remove: '-' } as const

const on = (one: Seg, fill: string | undefined): Seg => (fill === undefined ? one : { ...one, fill })

const sideRows = (side: Side | null, columns: number, digits: number): Seg[][] => {
  if (side === null) return [[seg(' '.repeat(columns))]]
  const fill = FILL[side.kind]
  const gutter = digits + 3
  const words = changedPart(side.text, side.pair).map(one => on(seg(one.text), one.isChanged ? WORD[side.kind] : fill))

  return foldSegs(words, columns - gutter).map((row, at) => [
    on(seg(at === 0 ? `${pad(String(side.no), digits, 'left')} ${SIGN[side.kind]} ` : ' '.repeat(gutter), 'dim'), fill),
    ...row,
    on(seg(' '.repeat(columns - gutter - segsWidth(row))), fill),
  ])
}

export const splitRows = (rows: readonly DiffRow[], columns: number): Seg[][] => {
  const half = Math.floor((columns - 1) / 2)
  const digits = Math.max(2, ...rows.map(one => (one.kind === 'hunk' ? 0 : String(one.kind === 'add' ? one.newNo : one.oldNo).length)), ...rows.map(one => (one.kind === 'context' ? String(one.newNo).length : 0)))

  return toSplit(rows).flatMap((row): Seg[][] => {
    if (row.kind === 'hunk') return [[seg(pad(`⋯ ${row.text}`, columns), 'info')]]
    const [left, right] = [sideRows(row.left, half, digits), sideRows(row.right, half, digits)]
    const empty = [seg(' '.repeat(half))]

    return Array.from({ length: Math.max(left.length, right.length) }, (_, at) => [...(left[at] ?? empty), seg(' '), ...(right[at] ?? empty)])
  })
}

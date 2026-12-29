// What every part of the pane is built from: rows of pieces, some of them buttons.
import type { Choice } from './branches'
import { clip, clipSegs, line, moving, seg, segsWidth, width, wrap } from './format'
import type { Seg, Tone } from './format'
import type { View } from '../types'

export type Action =
  | { kind: 'view'; patch: Partial<View> }
  | { kind: 'agent'; id: string }
  | { kind: 'fill'; text: string }
  /** Sent at once, as the person's own prompt. */
  | { kind: 'send'; text: string }
  | { kind: 'switch'; choice: Choice }
  | { kind: 'git'; verb: 'fetch' | 'pull' }
  /** Read the merge requests: nothing but this press ever does. */
  | { kind: 'mrs' }
  /** Let the token go to the repository's host, from now on. */
  | { kind: 'trust' }

// One piece of a row; with an action it is a button.
// `map` stands for the map of the repository, that many rows tall; `code` for a
// diff the surface draws itself; `input` for a field to type in.
export type Item = {
  segs: Seg[]
  action?: Action
  key?: string
  map?: { root: string; rows: number }
  code?: { source: string; path: string }
  input?: { key: string; placeholder: string }
  /** Where a press on it goes, in the browser. */
  link?: string
}
export type Row = Item[]

export const WIDE = 72

export const text = (segs: Seg[]): Row => [{ segs }]
export const blank: Row = text([seg(' ')])
export const note = (words: string, columns: number): Row[] => wrap(words, columns).map(one => text([seg(one, 'dim')]))

export const press = (segs: Seg[], columns: number, action: Action, key: string): Row => [
  { segs: [...segs, seg(' '.repeat(Math.max(0, columns - segsWidth(segs))))], action, key },
]

// Half a cell of the button's colour on each side, so neighbours stand one cell apart.
export const chip = (label: string, isOn = false, tone: Tone = 'normal'): Seg[] => [
  { text: '▐', tone, chip: { isOn, isEdge: true } },
  { text: label, tone, isBold: isOn, chip: { isOn, isEdge: false } },
  { text: '▌', tone, chip: { isOn, isEdge: true } },
]

export const button = (label: string, action: Action, key: string): Item => ({ segs: chip(label), action, key })

export const withButton = (left: Seg[], one: Item, columns: number): Row => {
  const room = columns - segsWidth(one.segs) - 1
  const start = clipSegs(left, room)

  return [{ segs: [...start, seg(' '.repeat(room - segsWidth(start) + 1))] }, one]
}

// The heading sits in its own rule: `Chat ─────────── 3 gần nhất`.
export const section = (title: string, right: string, columns: number, rows: Row[], tone: Tone = 'dim', isMoving = false): Row[] => {
  const end = right === '' ? '' : ` ${clip(right, Math.floor(columns / 2))}`
  const name = clip(title, columns - width(end) - 4)

  return [
    text([seg(name, tone === 'warn' ? 'warn' : 'info', true), seg(' '), moving(seg('─'.repeat(Math.max(0, columns - width(name) - width(end) - 1)), 'dim'), isMoving ? 'forth' : undefined), seg(end, tone)]),
    ...rows,
    blank,
  ]
}

export const switcher = <T extends string>(options: readonly (readonly [T, string])[], current: T, patch: (id: T) => Partial<View>): Row =>
  options.map(([id, label]): Item => ({ segs: chip(label, id === current), action: { kind: 'view', patch: patch(id) }, key: `switch-${id}` }))

// A row of a list that opens in place: `▸ name` folded, `▾ name` with its details under it.
export const listRows = <T extends { key: string; name: string }>(items: readonly T[], columns: number, open: string, right: (item: T) => Seg[], detail: (item: T) => Row[], closed = ''): Row[] =>
  items.flatMap((item): Row[] => {
    const isOpen = item.key === open
    const head = press(
      line([seg(`${closed === '' ? '' : '  '}${isOpen ? '▾ ' : '▸ '}`, 'dim'), seg(item.name, 'normal', isOpen)], columns, right(item)),
      columns,
      { kind: 'view', patch: { open: isOpen ? closed : item.key } },
      `open-${item.key}`,
    )

    return isOpen ? [head, ...detail(item), blank] : [head]
  })

// One cell between neighbours; what does not fit goes on to the next row.
export const flow = (items: readonly Item[], columns: number): Row[] => {
  const rows: Row[] = []
  let left = 0
  for (const one of items) {
    const size = segsWidth(one.segs)
    const last = rows.at(-1)
    if (last === undefined || size + 1 > left) {
      rows.push([one])
      left = columns - size
    } else {
      last.push({ segs: [seg(' ')] }, one)
      left -= size + 1
    }
  }

  return rows
}

// `‹ Trước  trang 2/3  Sau ›`, for what one drawing cannot hold; nothing for a single page.
export const pager = (page: number, count: number, columns: number, patch: (to: number) => Partial<View>): Row[] => {
  const turn = (label: string, to: number): Item => button(label, { kind: 'view', patch: patch(to) }, `page-${to}`)

  return count < 2 ? [] : flow([...(page > 0 ? [turn('‹ Trước', page - 1)] : []), { segs: [seg(`trang ${page + 1}/${count}`, 'dim')] }, ...(page < count - 1 ? [turn('Sau ›', page + 1)] : [])], columns)
}

// The end of a path says the most, so a long one loses its start.
export const shortPath = (path: string, columns: number) => {
  const parts = path.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, '~').split('/')
  let from = 0
  const shown = () => (from === 0 ? parts : ['…', ...parts.slice(from)]).join('/')
  while (width(shown()) > columns && from < parts.length - 1) from += 1

  return clip(shown(), columns)
}

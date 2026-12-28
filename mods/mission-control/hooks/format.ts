// Text measured in terminal cells. Everything a row holds goes through `line`,
// so no row is ever wider than the pane.

export type Tone = 'normal' | 'dim' | 'run' | 'ok' | 'warn' | 'bad' | 'info'

// Part of a button: its words on the button's colour, or its edge, a block
// character drawn in that colour.
// `scope` names the button that lights it under the pointer.
export type Chip = { isOn: boolean; isEdge: boolean; scope?: string }

// How a piece moves while work goes on: a packet along a line, forth or back, a
// packet down a stem, a gleam over a bar.
export type Motion = 'forth' | 'back' | 'down' | 'shine'

// `color` is a colour of the theme's that stands in for the tone's, `fill` one behind the text.
export type Seg = { text: string; tone: Tone; color?: string; fill?: string; isBold?: boolean; chip?: Chip; motion?: Motion; row?: number; isLit?: boolean }

// Control characters, and the marks that turn a row's direction: a file's words
// could use them to steer the terminal or to show other than what they say.
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g

export const hasControl = (text: string) => text.search(CONTROL) >= 0

export const bare = (text: string) => text.replace(CONTROL, '')

export const seg = (raw: string, tone: Tone = 'normal', isBold = false): Seg => {
  const text = bare(raw)

  return isBold ? { text, tone, isBold } : { text, tone }
}

const isWide = (code: number) =>
  (code >= 0x1100 && code <= 0x115f) ||
  (code >= 0x2e80 && code <= 0xa4cf) ||
  (code >= 0xac00 && code <= 0xd7a3) ||
  (code >= 0xf900 && code <= 0xfaff) ||
  (code >= 0xfe30 && code <= 0xfe6f) ||
  (code >= 0xff00 && code <= 0xff60) ||
  (code >= 0x1f300 && code <= 0x1faff)

const cell = (char: string) => {
  const code = char.codePointAt(0) ?? 0
  if (code < 0x20 || (code >= 0x300 && code <= 0x36f) || code === 0x200d || (code >= 0xfe00 && code <= 0xfe0f)) {
    return 0
  }

  return isWide(code) ? 2 : 1
}

export const width = (text: string) => {
  let total = 0
  for (const char of text) total += cell(char)

  return total
}

// One row of plain text: composed accents, no line breaks or control characters.
export const flat = (text: string) => text.normalize('NFC').replace(/[\s\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim()

export const clip = (text: string, columns: number) => {
  if (columns <= 0) return ''
  if (width(text) <= columns) return text
  let out = ''
  let used = 0
  for (const char of text) {
    const next = cell(char)
    if (used + next > columns - 1) break
    out += char
    used += next
  }

  return `${out}…`
}

export const pad = (text: string, columns: number, side: 'left' | 'right' = 'right') => {
  const cut = clip(text, columns)
  const space = ' '.repeat(Math.max(0, columns - width(cut)))

  return side === 'right' ? cut + space : space + cut
}

export const segsWidth = (segs: readonly Seg[]) => segs.reduce((sum, one) => sum + width(one.text), 0)

export const clipSegs = (segs: readonly Seg[], columns: number): Seg[] => {
  const out: Seg[] = []
  let left = columns
  for (const one of segs) {
    if (left <= 0) break
    const text = clip(one.text, left)
    if (text !== '') out.push({ ...one, text })
    left -= width(text)
    if (text !== one.text) break
  }

  return out
}

// `left` fills the row and gives way; `right` stays at the right edge.
export const line = (left: readonly Seg[], columns: number, right: readonly Seg[] = []): Seg[] => {
  const end = clipSegs(right, columns)
  const endWidth = segsWidth(end)
  if (endWidth === 0) return clipSegs(left, columns)
  const start = clipSegs(left, Math.max(0, columns - endWidth - 1))

  return [...start, seg(' '.repeat(Math.max(0, columns - endWidth - segsWidth(start)))), ...end]
}

// Cut anywhere, for text whose spaces matter.
export const foldSegs = (segs: readonly Seg[], columns: number): Seg[][] => {
  const rows: Seg[][] = [[]]
  let left = columns
  for (const one of segs) {
    let text = ''
    for (const char of one.text) {
      const size = cell(char)
      if (size > left) {
        if (text !== '') rows.at(-1)?.push({ ...one, text })
        rows.push([])
        text = ''
        left = columns
      }
      text += char
      left -= size
    }
    if (text !== '') rows.at(-1)?.push({ ...one, text })
  }

  return rows
}

export const wrap = (text: string, columns: number, maxLines = 40): string[] => {
  const out: string[] = []
  for (const paragraph of text.normalize('NFC').split('\n')) {
    let row = ''
    for (const word of paragraph.trim().split(/\s+/)) {
      const joined = row === '' ? word : `${row} ${word}`
      if (width(joined) <= columns) {
        row = joined
        continue
      }
      if (row !== '') out.push(row)
      row = clip(word, columns)
    }
    out.push(row)
  }

  return out.length > maxLines ? [...out.slice(0, maxLines), '…'] : out
}

export const duration = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = String(total % 60).padStart(2, '0')

  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`
}

export const hour = (at: number) => {
  if (at === 0) return ''
  const date = new Date(at)

  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export const day = (at: number) => {
  const date = new Date(at)

  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')} ${hour(at)}`
}

export const ago = (ms: number) => {
  const minutes = Math.floor(ms / 60000)
  if (minutes < 1) return 'vừa xong'
  if (minutes < 60) return `${minutes} phút trước`
  const days = Math.floor(minutes / 1440)
  if (days < 1) return `${Math.floor(minutes / 60)} giờ trước`

  return days < 30 ? `${days} ngày trước` : days < 365 ? `${Math.floor(days / 30)} tháng trước` : `${Math.floor(days / 365)} năm trước`
}

// The hour alone for one of the same day.
export const moment = (at: number, now: number) => (new Date(at).toDateString() === new Date(now).toDateString() ? hour(at) : day(at))

export const tokens = (count: number) => {
  if (count >= 999_500) return `${+(count / 1_000_000).toFixed(1)}M`
  if (count >= 1000) return `${count >= 10_000 ? Math.round(count / 1000) : +(count / 1000).toFixed(1)}k`

  return count > 0 ? String(count) : ''
}

export const bar = (done: number, total: number, columns: number) => {
  const filled = total === 0 ? 0 : Math.round((done / total) * columns)

  return '█'.repeat(filled) + '░'.repeat(columns - filled)
}

export const moving = (one: Seg, motion: Motion | undefined, row = 0): Seg => (motion === undefined ? one : { ...one, motion, ...(motion === 'down' ? { row } : {}) })

// The engine drops a whole drawing over one hover scope longer than 64
// characters, and a path or a name in a key easily is.
export const scopeOf = (key: string) => {
  if (key.length <= 64) return key
  let hash = 7
  for (let at = 0; at < key.length; at += 1) hash = (hash * 31 + key.charCodeAt(at)) >>> 0

  return `${key.slice(0, 12)}-${key.length}-${hash.toString(36)}`
}

// How many of the parts fit in one drawing, by what each weighs in it.
export const fitting = (sizes: readonly number[], most: number) => {
  let sum = 0
  const at = sizes.findIndex(size => (sum += size) > most)

  return at < 0 ? sizes.length : at
}

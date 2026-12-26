// What moves in a row, one frame at a time. Every row counts from the same
// clock, so two rows of one arrow stay in step.
import type { Seg } from './format'

export const STEP_MS = 120

const SPIN = ['◐', '◓', '◑', '◒']
const LINE = '─╌━'
const LIT: Partial<Seg> = { isLit: true, isBold: true }

export const moves = (one: Seg) => one.motion !== undefined || one.text.includes('◐')

// Neighbours that look the same share a piece: a row stays a handful of pieces.
const join = (cells: readonly { char: string; isLit: boolean }[], base: Seg): Seg[] => {
  const out: Seg[] = []
  let wasLit: boolean | null = null
  for (const { char, isLit } of cells) {
    const last = out.at(-1)
    if (last !== undefined && wasLit === isLit) last.text += char
    else out.push({ ...base, text: char, ...(isLit ? LIT : {}) })
    wasLit = isLit
  }

  return out
}

export const frameOf = (segs: readonly Seg[], tick: number): Seg[] =>
  segs.flatMap((one): Seg[] => {
    const text = one.text.replaceAll('◐', SPIN[Math.floor(tick / 2) % SPIN.length] ?? '◐')
    if (one.motion === undefined) return [{ ...one, text }]
    const chars = [...text]
    if (one.motion === 'shine') {
      const at = tick % (chars.length + 8)

      return join(chars.map((char, index) => ({ char, isLit: char === '█' && index <= at && index > at - 3 })), one)
    }
    if (one.motion === 'down') {
      const isLit = Math.floor(tick / 2) % 3 === (one.row ?? 0) % 3

      return join(chars.map(char => ({ char: isLit && char === '│' ? '●' : char, isLit })), one)
    }
    // A bright head and its tail run along the line, the way the call goes.
    const gap = Math.min(24, chars.length + 4)
    const cells = chars.map((char, index) => {
      const place = one.motion === 'back' ? chars.length - 1 - index : index
      const behind = (((tick - place) % gap) + gap) % gap
      const isLit = LINE.includes(char) && behind < 2

      return { char: isLit ? (behind === 0 ? '●' : '•') : char, isLit }
    })

    return join(cells, one)
  })

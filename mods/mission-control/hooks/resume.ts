import { flat } from './format'
import { promptText } from './observe'

// The first kilobytes of a transcript hold its opening prompt; that is all a title needs.
export const HEAD_BYTES = 65536

// The transcript's file name is the session's id.
export const idOf = (name: string) => (name.endsWith('.jsonl') ? name.slice(0, -'.jsonl'.length) : '')

// The first prompt the person wrote, as one line. Rows that are not JSON, not
// the person's, or only tags (a command's caveat) are skipped.
export const firstPrompt = (head: string) => {
  for (const raw of head.split('\n')) {
    let row: unknown
    try {
      row = JSON.parse(raw)
    } catch {
      continue
    }
    if (typeof row !== 'object' || row === null) continue
    const { type, message } = row as { type?: unknown; message?: { role?: unknown; content?: unknown } }
    if (type !== 'user' || message?.role !== 'user') continue
    const content = message.content
    const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map(block => (typeof block?.text === 'string' ? block.text : '')).join(' ') : ''
    const words = flat(promptText(text))
    if (words !== '') return words
  }

  return ''
}

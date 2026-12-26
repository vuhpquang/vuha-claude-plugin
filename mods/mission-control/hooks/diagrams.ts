import type { Status, Workflow, WorkflowAgent } from '../types'
import { clip, duration, line, moving, pad, seg, width } from './format'
import type { Motion, Seg, Tone } from './format'
import { phaseStats } from './workflow'
import type { PhaseStat } from './workflow'

export const ICON: Record<Status, string> = { pending: '○', running: '◐', done: '✓', failed: '✗' }
export const TONE: Record<Status, Tone> = { pending: 'dim', running: 'run', done: 'ok', failed: 'bad' }

export const elapsed = (one: { startedAt: number; endedAt: number }, now: number) =>
  one.startedAt === 0 ? '' : duration((one.endedAt || now) - one.startedAt)

// What an agent's own state adds to its workflow row: `stalled`, `retry ×3`.
export type Flags = ReadonlyMap<string, string>

// Cells to draw lines and labels on, read back as rows.
class Canvas {
  private readonly rows: { char: string; tone: Tone; isBold: boolean; motion: Motion | undefined }[][] = []

  constructor(private readonly columns: number) {}

  put(x: number, y: number, text: string, tone: Tone = 'normal', isBold = false, motion?: Motion) {
    while (this.rows.length <= y) {
      this.rows.push(Array.from({ length: this.columns }, () => ({ char: ' ', tone: 'normal' as Tone, isBold: false, motion: undefined })))
    }
    let at = x
    for (const char of text) {
      const cells = width(char)
      if (cells === 0) continue
      if (at >= 0 && at + cells <= this.columns) {
        const row = this.rows[y]
        if (row !== undefined) {
          row[at] = { char, tone, isBold, motion }
          if (cells === 2) row[at + 1] = { char: '', tone, isBold, motion }
        }
      }
      at += cells
    }
  }

  center(x: number, y: number, text: string, tone?: Tone, isBold?: boolean) {
    this.put(x - Math.floor(width(text) / 2), y, text, tone, isBold)
  }

  box(x: number, y: number, columns: number, title: string, note: string, tone: Tone) {
    const inner = columns - 2
    this.put(x, y, `╭${'─'.repeat(inner)}╮`, tone)
    for (const [offset, text, textTone, isBold] of [
      [1, title, 'normal', true],
      [2, note, tone === 'ok' ? 'dim' : tone, false],
    ] as const) {
      this.put(x, y + offset, '│', tone)
      this.center(x + Math.floor(columns / 2), y + offset, clip(text, inner), textTone, isBold)
      this.put(x + columns - 1, y + offset, '│', tone)
    }
    this.put(x, y + 3, `╰${'─'.repeat(inner)}╯`, tone)
  }

  segs(): Seg[][] {
    return this.rows.map((row, y) => {
      const out: Seg[] = []
      for (const one of row) {
        const last = out.at(-1)
        if (last !== undefined && last.tone === one.tone && (last.isBold ?? false) === one.isBold && last.motion === one.motion) last.text += one.char
        else out.push(moving(seg(one.char, one.tone, one.isBold), one.motion, y))
      }

      return out
    })
  }
}

const count = (phase: PhaseStat) => (phase.status === 'running' ? `${phase.done}/${phase.total} agent` : `${phase.total} agent`)

const phaseNote = (phase: PhaseStat, now: number) =>
  phase.total === 0
    ? `${ICON[phase.status]} ${phase.status}`
    : `${ICON[phase.status]} ${phase.isInferred ? '≈ ' : ''}${count(phase)} · ${elapsed(phase, now)}`

export type Child = { title: string; note: string; tone: Tone; icon: string }

// The agents of a phase worth a place of their own: what runs or failed; the
// rest is one entry.
export const childrenOf = (agents: readonly WorkflowAgent[], flags: Flags, now: number, room: number): Child[] => {
  const done = agents.filter(one => one.status === 'done')
  const rest = agents.filter(one => one.status !== 'done')
  const all: Child[] = rest.map(one => {
    const flag = flags.get(one.id)

    return {
      title: one.label,
      note: flag ?? (one.status === 'failed' ? 'failed' : elapsed(one, now)),
      tone: flag !== undefined ? 'warn' : TONE[one.status],
      icon: flag !== undefined ? '!' : ICON[one.status],
    }
  })
  all.sort((a, b) => Number(b.tone === 'warn') - Number(a.tone === 'warn'))
  const first: Child[] = done.length > 0 ? [{ title: `${done.length} agent`, note: 'done', tone: 'ok', icon: '✓' }] : []
  const free = Math.max(1, room - first.length)
  if (all.length <= free) return [...first, ...all]

  return [...first, ...all.slice(0, free - 1), { title: `+${all.length - free + 1} agent`, note: 'running', tone: 'run', icon: '◐' }]
}

export const timeline = (run: Workflow, flags: Flags, now: number, columns: number): Seg[][] => {
  const total = Math.max(1000, (run.endedAt || now) - run.startedAt)
  const names = columns >= 72 ? 20 : 12
  const track = Math.max(4, columns - names - 10)
  const row = (one: { startedAt: number; endedAt: number }, icon: string, tone: Tone, name: string, isBold: boolean): Seg[] => {
    const start = Math.min(track - 1, Math.max(0, Math.floor(((one.startedAt - run.startedAt) / total) * track)))
    const end = Math.min(track, Math.max(start + 1, Math.round((((one.endedAt || now) - run.startedAt) / total) * track)))
    const isStarted = one.startedAt > 0

    return line(
      [
        seg(`${icon} `, tone),
        seg(`${pad(name, names)} `, isStarted ? 'normal' : 'dim', isBold),
        ...(isStarted ? [seg('·'.repeat(start), 'dim'), moving(seg('█'.repeat(end - start), tone), tone === 'run' ? 'shine' : undefined), seg('·'.repeat(track - end), 'dim')] : [seg('·'.repeat(track), 'dim')]),
      ],
      columns,
      [seg(pad(elapsed(one, now), 6, 'left'), 'dim')],
    )
  }

  return phaseStats(run).flatMap(phase => {
    const head = row(phase, ICON[phase.status], TONE[phase.status], `${phase.isInferred ? '≈' : ''}${phase.name}${phase.total > 1 ? ` (${phase.total})` : ''}`, true)
    if (phase.status !== 'running' || phase.total < 2) return [head]
    const done = phase.agents.filter(one => one.status === 'done')
    const rest = phase.agents.filter(one => one.status !== 'done')
    const merged =
      done.length === 0
        ? []
        : [row({ startedAt: Math.min(...done.map(one => one.startedAt)), endedAt: Math.max(...done.map(one => one.endedAt)) }, '✓', 'ok', `  ${done.length} done`, false)]

    return [
      head,
      ...merged,
      ...rest.slice(0, 10).map(one => row(one, flags.has(one.id) ? '!' : ICON[one.status], flags.has(one.id) ? 'warn' : TONE[one.status], `  ${one.label}`, false)),
      ...(rest.length > 10 ? [line([seg(`    +${rest.length - 10} agent`, 'dim')], columns)] : []),
    ]
  })
}

export const flow = (run: Workflow, flags: Flags, now: number, columns: number): Seg[][] => {
  const canvas = new Canvas(columns)
  const box = 28
  const middle = Math.floor(columns / 2)
  const left = middle - box / 2
  let y = 0
  const arrow = (tone: Tone) => {
    const motion = tone === 'run' ? 'down' : undefined
    canvas.put(middle, y, '│', tone, false, motion)
    canvas.put(middle, y + 1, '▼', tone, false, motion)
    y += 2
  }
  canvas.box(left, y, box, 'main', `Workflow(${run.name})`, 'ok')
  y += 4
  for (const phase of phaseStats(run)) {
    const tone = TONE[phase.status]
    arrow(tone)
    canvas.box(left, y, box, phase.name, phaseNote(phase, now), tone)
    y += 4
    if (phase.status !== 'running' || phase.total < 2) continue

    const children = childrenOf(phase.agents, flags, now, Math.min(5, Math.floor((columns + 1) / 18)))
    const size = Math.min(22, Math.floor((columns - children.length + 1) / children.length))
    const start = Math.floor((columns - (size + 1) * children.length + 1) / 2)
    const centers = children.map((_, index) => start + index * (size + 1) + Math.floor(size / 2))
    const first = Math.min(middle, ...centers)
    const last = Math.max(middle, ...centers)
    // One line across, with a branch at each child and the phase's own at the middle.
    const across = (top: boolean, row: number) => {
      for (let x = first; x <= last; x += 1) {
        const isChild = centers.includes(x)
        const isMiddle = x === middle
        const [startCorner, endCorner, branch, stem] = top ? ['╭', '╮', '┬', '┴'] : ['╰', '╯', '┴', '┬']
        const char = isChild && isMiddle ? (first === last ? '│' : '┼') : isMiddle ? stem : isChild ? (x === first ? startCorner : x === last ? endCorner : branch) : '─'
        canvas.put(x, row, char, top ? tone : 'dim', false, !top ? undefined : x < middle ? 'back' : 'forth')
      }
    }
    across(true, y)
    for (const x of centers) canvas.put(x, y + 1, '▼', tone, false, 'down')
    y += 2
    children.forEach((child, index) => canvas.box(start + index * (size + 1), y, size, child.title, `${child.icon} ${child.note}`, child.tone))
    y += 4
    across(false, y)
    y += 1
  }
  const isOver = run.status !== 'running'
  arrow(isOver ? TONE[run.status] : 'dim')
  canvas.box(left, y, box, 'main', isOver ? `${ICON[run.status]} nhận kết quả` : '○ chờ kết quả', isOver ? TONE[run.status] : 'dim')

  return canvas.segs()
}

export type Call = { from: string; to: string; text: string; status: Status; isReturn: boolean }

export const calls = (run: Workflow, now: number): Call[] => {
  const phases = phaseStats(run).filter(one => one.total > 0)

  return [
    { from: 'You', to: 'main', text: 'prompt', status: 'done', isReturn: false },
    { from: 'main', to: run.name, text: 'Workflow', status: 'done', isReturn: false },
    ...phases.flatMap((phase): Call[] => [
      { from: run.name, to: phase.name, text: `${phase.total} agent`, status: phase.status, isReturn: false },
      {
        from: phase.name,
        to: run.name,
        text: phase.status === 'running' ? `${phase.done}/${phase.total} done` : elapsed(phase, now),
        status: phase.status,
        isReturn: true,
      },
    ]),
    { from: run.name, to: 'main', text: run.status === 'running' ? 'chờ kết quả' : 'kết quả', status: run.status === 'running' ? 'pending' : run.status, isReturn: true },
  ]
}

export const sequence = (run: Workflow, now: number, columns: number): Seg[][] => {
  const all = calls(run, now)
  const phases = [...new Set(all.map(one => one.to))].filter(one => one !== 'You' && one !== 'main' && one !== run.name)
  // Lanes under 12 cells cannot hold a label: the newest phases stay.
  const shown = phases.slice(-Math.max(1, Math.floor(columns / 12) - 3))
  const lanes = ['You', 'main', run.name, ...shown]
  const size = Math.floor(columns / lanes.length)
  const at = new Map(lanes.map((name, index) => [name, index * size + Math.floor(size / 2)]))
  const canvas = new Canvas(columns)
  for (const [name, x] of at) canvas.center(x, 0, clip(name, size - 1), name === run.name ? 'run' : 'info', true)
  let y = 1
  const rails = () => {
    for (const [name, x] of at) canvas.put(x, y, name === run.name ? '┃' : '│', name === run.name ? 'run' : 'dim')
  }
  if (shown.length < phases.length) {
    rails()
    y += 1
    rails()
    canvas.center(Math.floor(columns / 2), y, ` … ${phases.length - shown.length} phase trước `, 'dim')
    y += 1
  }
  for (const call of all) {
    const from = at.get(call.from)
    const to = at.get(call.to)
    if (from === undefined || to === undefined) continue
    const start = Math.min(from, to) + 1
    const end = Math.max(from, to) - 1
    rails()
    canvas.center(Math.floor((start + end + 1) / 2), y, ` ${clip(`${ICON[call.status]} ${call.text}`, end - start - 1)} `)
    y += 1
    rails()
    const tone = TONE[call.status]
    canvas.put(start, y, (call.isReturn ? '╌' : '─').repeat(end - start + 1), tone, false, call.status !== 'running' ? undefined : to > from ? 'forth' : 'back')
    canvas.put(to > from ? end : start, y, to > from ? '▶' : '◀', tone)
    y += 1
  }

  return canvas.segs()
}

export const flowList = (run: Workflow, flags: Flags, now: number, columns: number): Seg[][] => {
  const inner = columns - 4
  const block = (title: string, note: string, tone: Tone, children: readonly Child[] = []): Seg[][] => [
    [seg(`╭${'─'.repeat(columns - 2)}╮`, tone)],
    [seg('│ ', tone), ...line([seg(title, 'normal', true)], inner, [seg(note || ' ', 'dim')]), seg(' │', tone)],
    ...children.map(child => [
      seg('│ ', tone),
      ...line([seg(`${child.icon} `, child.tone), seg(child.title)], inner, [seg(child.note || ' ', child.tone === 'warn' ? 'warn' : 'dim')]),
      seg(' │', tone),
    ]),
    [seg(`╰${'─'.repeat(columns - 2)}╯`, tone)],
  ]
  const isOver = run.status !== 'running'

  return [
    ...block('main', 'Workflow', 'ok'),
    ...phaseStats(run).flatMap(phase => [
      [moving(seg('  │', TONE[phase.status]), phase.status === 'running' ? 'down' : undefined)],
      ...block(
        `${ICON[phase.status]} ${phase.isInferred ? '≈ ' : ''}${phase.name}`,
        phase.total === 0 ? phase.status : `${phase.status === 'running' ? `${phase.done}/` : ''}${phase.total} · ${elapsed(phase, now)}`,
        TONE[phase.status],
        phase.status === 'running' && phase.total > 1 ? childrenOf(phase.agents, flags, now, 7) : [],
      ),
    ]),
    [seg('  │', 'dim')],
    ...block(`${isOver ? ICON[run.status] : '○'} main`, isOver ? 'kết quả' : 'chờ', isOver ? TONE[run.status] : 'dim'),
  ]
}

export const sequenceList = (run: Workflow, now: number, columns: number): Seg[][] =>
  calls(run, now).map(call => line([seg(`${ICON[call.status]} `, TONE[call.status]), seg(`${call.from} → ${call.to}`)], columns, [seg(call.text, 'dim')]))

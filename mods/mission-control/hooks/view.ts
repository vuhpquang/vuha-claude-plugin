import type {
  Agent, Backlog, CatalogEntry, HookEvent, Message, OtherSession, PastSession, Plan, PlanStep, RecentFile, Repo, Rule, Run, Session, Skill, Tab, Task, Usage, View, Workflow,
} from '../types'
import { alertsOf } from './agents'
import type { Alert, Limits } from './agents'
import { heightOf } from './atlas'
import { addPrompt, columnsOf, startPrompt } from './backlog'
import { elapsed, flow, flowList, ICON, sequence, sequenceList, timeline, TONE } from './diagrams'
import { bar, clip, clipSegs, day, duration, flat, hour, line, moving, pad, seg, segsWidth, tokens, width, wrap } from './format'
import type { Seg, Tone } from './format'
import { progress } from './plan'
import { summarize } from './runs'
import { countOf, hasReports, pipeline, stepOf } from './skills'
import { cellsOf, toneOf, windowLabel } from './usage'
import { phaseStats } from './workflow'
import { changedLines, orderRepos } from './workspace'

export type Model = {
  session: Session
  usage: Usage | null
  skills: readonly Skill[]
  skillCatalog: readonly CatalogEntry[]
  agentCatalog: readonly CatalogEntry[]
  workflows: readonly Workflow[]
  agents: readonly Agent[]
  rules: readonly Rule[]
  hooks: readonly HookEvent[]
  repos: readonly Repo[]
  files: readonly RecentFile[]
  chat: readonly Message[]
  plan: Plan
  backlog: Backlog
  /** The repository on the map and how many files it has; none until listed. */
  atlas: { root: string; files: number }
  runs: readonly Run[]
  others: readonly OtherSession[]
  resumable: readonly PastSession[]
  view: View
  now: number
  limits: Limits
  reviewLines: number
}

export type Action =
  | { kind: 'view'; patch: Partial<View> }
  | { kind: 'agent'; id: string }
  | { kind: 'fill'; text: string }

// One piece of a row; with an action it is a button.
// `map` stands for the map of the repository, that many rows tall.
export type Item = { segs: Seg[]; action?: Action; key?: string; map?: { root: string; rows: number } }
export type Row = Item[]

export const WIDE = 72

export const TABS: readonly { id: Tab; label: string; letter: string }[] = [
  { id: 'overview', label: 'Overview', letter: 'O' },
  { id: 'plan', label: 'Plan', letter: 'P' },
  { id: 'workspace', label: 'Workspace', letter: 'W' },
  { id: 'history', label: 'History', letter: 'H' },
  { id: 'skills', label: 'Skills', letter: 'S' },
  { id: 'workflow', label: 'Workflow', letter: 'F' },
  { id: 'agents', label: 'Agents', letter: 'A' },
  { id: 'rules', label: 'Rules', letter: 'R' },
]

const text = (segs: Seg[]): Row => [{ segs }]
const blank: Row = text([seg(' ')])
const note = (words: string, columns: number): Row[] => wrap(words, columns).map(one => text([seg(one, 'dim')]))

const press = (segs: Seg[], columns: number, action: Action, key: string): Row => [
  { segs: [...segs, seg(' '.repeat(Math.max(0, columns - segsWidth(segs))))], action, key },
]

// Half a cell of the button's colour on each side, so neighbours stand one cell apart.
const chip = (label: string, isOn = false, tone: Tone = 'normal'): Seg[] => [
  { text: '▐', tone, chip: { isOn, isEdge: true } },
  { text: label, tone, isBold: isOn, chip: { isOn, isEdge: false } },
  { text: '▌', tone, chip: { isOn, isEdge: true } },
]

const button = (label: string, action: Action, key: string): Item => ({ segs: chip(label), action, key })

const withButton = (left: Seg[], one: Item, columns: number): Row => {
  const room = columns - segsWidth(one.segs) - 1
  const start = clipSegs(left, room)

  return [{ segs: [...start, seg(' '.repeat(room - segsWidth(start) + 1))] }, one]
}

// The heading sits in its own rule: `Chat ─────────── 3 gần nhất`.
const section = (title: string, right: string, columns: number, rows: Row[], tone: Tone = 'dim', isMoving = false): Row[] => {
  const end = right === '' ? '' : ` ${clip(right, Math.floor(columns / 2))}`
  const name = clip(title, columns - width(end) - 4)

  return [
    text([seg(name, tone === 'warn' ? 'warn' : 'info', true), seg(' '), moving(seg('─'.repeat(Math.max(0, columns - width(name) - width(end) - 1)), 'dim'), isMoving ? 'forth' : undefined), seg(end, tone)]),
    ...rows,
    blank,
  ]
}

const switcher = <T extends string>(options: readonly (readonly [T, string])[], current: T, patch: (id: T) => Partial<View>): Row =>
  options.map(([id, label]): Item => ({ segs: chip(label, id === current), action: { kind: 'view', patch: patch(id) }, key: `switch-${id}` }))

export const runningAgents = (model: Model) => model.agents.filter(one => one.status === 'running' && one.id !== 'main')

export const alerts = (model: Model): Alert[] => alertsOf(model.agents, model.now, model.limits)

const stepLabel = (skill: Skill, index: number, total: number) => (hasReports(skill) ? `step ${Math.max(1, index + 1)}/${total}` : `≈ step ?/${total}`)

const latestWorkflow = (model: Model) => model.workflows.findLast(one => one.status === 'running') ?? model.workflows.at(-1)

const runningSkill = (model: Model) => model.skills.findLast(one => one.status === 'running')

const flagsOf = (model: Model) => new Map(alerts(model).map(one => [one.agentId, one.kind.toLowerCase()]))

// Read as "home → where the last edit was".
const activeRepo = (model: Model) => model.repos.filter(one => one.edits > 0).sort((a, b) => b.at - a.at)[0] ?? model.repos.find(one => one.isHome)

const diffOf = (repo: Repo): Seg[] =>
  repo.files > 0
    ? [seg(`+${repo.added}`, 'ok'), seg(' '), seg(`-${repo.removed}`, 'bad'), seg(` · ${repo.files} file`, 'dim')]
    : [seg(repo.files < 0 ? 'chưa đo diff' : 'clean', 'dim')]

// The end of a path says the most, so a long one loses its start.
const shortPath = (path: string, columns: number) => {
  const parts = path.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, '~').split('/')
  let from = 0
  const shown = () => (from === 0 ? parts : ['…', ...parts.slice(from)]).join('/')
  while (width(shown()) > columns && from < parts.length - 1) from += 1

  return clip(shown(), columns)
}

// Which model answers, how hard it thinks and how full its window is.
const engineLine = ({ session, usage }: Model, columns: number, lead: string): Seg[] => {
  if (usage === null) return line([seg(lead, 'dim'), seg('đang đọc model', 'dim')], columns)
  const isWide = columns >= WIDE
  const tone = toneOf(usage.percentage)
  const effort = session.effort ?? ''

  return line(
    [seg(lead, 'dim'), seg(usage.model, 'info', true), ...(effort === '' ? [] : [seg(' · ', 'dim'), seg(effort), seg(isWide ? ' effort' : '', 'dim')])],
    columns,
    [seg('ctx ', 'dim'), ...(isWide ? [seg(`${bar(Math.min(100, usage.percentage), 100, 10)} `, tone)] : []), seg(`${usage.percentage}%`, tone, true)],
  )
}

const header = (model: Model, columns: number): Row[] => {
  const { session } = model
  const home = model.repos.find(one => one.isHome)
  const name = (home?.name ?? session.cwd.split('/').at(-1)) || 'session'
  const active = activeRepo(model)
  const elsewhere = active === undefined || active.isHome ? '' : `→ ${[active.name, active.branch].filter(Boolean).join(' · ')}`
  const branch = home === undefined || home.branch === '' ? '' : `⑂ ${home.branch}`
  const icon = isLive(model) ? seg('◐ ', 'run') : seg('○ ', 'dim')
  const isOneLine = width(name) + width(branch) + 3 <= columns
  const diff = home === undefined || home.branch === '' ? [] : diffOf(home)
  const folder = shortPath(session.cwd, columns - segsWidth(diff) - 3)

  return [
    ...(isOneLine
      ? [text(line([icon, seg(name, 'normal', true)], columns, [seg(branch, 'info')]))]
      : [text(line([icon, seg(name, 'normal', true)], columns)), text(line([seg('  '), seg(branch, 'info')], columns))]),
    ...(folder === '' ? [] : [text(line([seg('  '), seg(folder, 'dim')], columns, diff))]),
    ...(model.usage === null ? [] : [text(engineLine(model, columns, '  '))]),
    ...(elsewhere === '' ? [] : [text(line([seg('  '), seg(elsewhere, 'run')], columns))]),
    ...(session.goal === '' ? [] : [text(line([seg('  '), seg(session.goal)], columns))]),
  ]
}

// Buttons two rows tall: half a row of their colour above the words and below.
// Where the names do not fit, a closed tab keeps its letter.
const tabs = (model: Model, columns: number): Row[] => {
  const hasAlert = alerts(model).length > 0
  const { tab } = model.view
  const mark = (id: Tab) => (id === 'agents' && hasAlert && id !== tab ? '!' : '')
  const forms = [
    TABS.map(({ id, label }) => `${label}${mark(id)}`),
    TABS.map(({ id, label, letter }) => (id === tab ? label : `${letter}${mark(id)}`)),
  ]
  const words = forms.find(all => all.reduce((sum, one) => sum + width(one) + 2, 0) <= columns)
  if (words === undefined) {
    return [TABS.flatMap(({ id, letter }): Item[] => [
      { segs: [seg(`${letter}${mark(id)}`, id === tab ? 'run' : mark(id) === '' ? 'dim' : 'warn', id === tab)], action: { kind: 'view', patch: { tab: id } }, key: `tab-${id}` },
      { segs: [seg(' ')] },
    ])]
  }
  const edge = (left: string, middle: string, right: string): Row => [
    { segs: TABS.map(({ id }, index): Seg => ({ text: `${left}${middle.repeat(width(words[index] ?? ''))}${right}`, tone: 'normal', chip: { isOn: id === tab, isEdge: true, scope: `tab-${id}` } })) },
  ]

  return [
    edge('▗', '▄', '▖'),
    TABS.map(({ id }, index): Item => ({ segs: chip(words[index] ?? '', id === tab, mark(id) === '' ? 'normal' : 'warn'), action: { kind: 'view', patch: { tab: id } }, key: `tab-${id}` })),
    edge('▝', '▀', '▘'),
  ]
}

const alertRows = (model: Model, columns: number): Row[] =>
  alerts(model).flatMap(one => {
    const icon = one.kind === 'Retry loop' ? '↻' : '!'
    const open = button('Open', { kind: 'agent', id: one.agentId }, `alert-${one.key}`)

    return columns >= WIDE
      ? [withButton([seg(`${icon} `, 'warn'), seg(pad(one.kind, 11), 'warn', true), seg(one.text)], open, columns)]
      : [withButton([seg(`${icon} `, 'warn'), seg(one.kind, 'warn', true)], open, columns), text(line([seg('  '), seg(one.text)], columns))]
  })

const PLAN_ICON = { pending: 'pending', in_progress: 'running', done: 'done' } as const

const planRow = (one: PlanStep, columns: number) => {
  const status = PLAN_ICON[one.status]

  return text(line([seg(`${ICON[status]} `, TONE[status]), seg(one.title, one.status === 'done' ? 'dim' : 'normal', one.status === 'in_progress')], columns))
}

const planSection = (model: Model, columns: number, isShort: boolean): Row[] => {
  const { plan } = model
  const { done, total, current } = progress(plan.steps)
  if (total === 0) return []
  // The short form keeps the step at hand in sight, with one done above it.
  const from = isShort && total > 6 ? Math.min(Math.max(0, (current === null ? done : plan.steps.indexOf(current)) - 1), total - 5) : 0
  const shown = isShort && total > 6 ? plan.steps.slice(from, from + 5) : plan.steps
  const rest = total - shown.length

  return section(plan.goal === null ? 'Plan' : `Plan: ${plan.goal}`, `${done}/${total}`, columns, [
    ...(isShort ? [] : [text([moving(seg(bar(done, total, Math.min(40, columns)), 'info'), done < total ? 'shine' : undefined)])]),
    ...shown.flatMap(one => [
      planRow(one, columns),
      ...(isShort || one.note === undefined ? [] : wrap(one.note, columns - 2).map(words => text([seg(`  ${words}`, 'dim')]))),
    ]),
    ...(rest > 0 ? [press([seg(`  +${rest} bước`, 'dim')], columns, { kind: 'view', patch: { tab: 'plan' } }, 'plan-more')] : []),
  ], 'dim', current !== null)
}

const taskRows = (task: Task, isOpen: boolean, icon: Seg, columns: number): Row[] => {
  const met = task.checks.filter(one => one.isDone).length
  const right = [
    ...(task.priority === 'high' ? [seg('high ', 'warn')] : []),
    ...(task.checks.length > 0 ? [seg(`${met}/${task.checks.length} `, 'dim')] : []),
    seg(isOpen ? '▾' : '▸', 'dim'),
  ]
  const head = press(
    line([icon, ...(columns >= WIDE ? [seg(pad(task.id, 10), 'dim')] : []), seg(task.title, 'normal', isOpen)], columns, right),
    columns,
    { kind: 'view', patch: { task: isOpen ? '' : task.id } },
    `task-${task.id}`,
  )
  if (!isOpen) return [head]

  return [
    head,
    ...(columns >= WIDE ? [] : [text(line([seg(`  ${task.id}`, 'dim')], columns))]),
    ...(task.description === '' ? [] : wrap(task.description, columns - 2, 12).map(one => text([seg(`  ${one}`)]))),
    ...task.checks.map(one => text(line([seg(one.isDone ? '  ✓ ' : '  ○ ', one.isDone ? 'ok' : 'dim'), seg(one.text, one.isDone ? 'dim' : 'normal')], columns))),
    text(line([seg(`  ${task.path}`, 'dim')], columns)),
    [{ segs: [seg('  ')] }, button('▶ Start', { kind: 'fill', text: startPrompt(task) }, `start-${task.id}`)],
    blank,
  ]
}

const planTab = (model: Model, columns: number): Row[] => {
  const { backlog, view } = model
  const plan = planSection(model, columns, false)
  const board = columnsOf(backlog)
  const open = board.filter(one => one.kind !== 'done').reduce((sum, one) => sum + one.tasks.length, 0)
  const add = button('+ Add task', { kind: 'fill', text: addPrompt(backlog) }, 'add-task')

  return [
    ...(plan.length > 0 ? plan : section('Plan', '', columns, note('Chưa có plan. Claude ghi các bước ở đây khi việc có từ 3 bước trở lên.', columns))),
    ...section(
      backlog.source === '' ? 'Backlog' : `Backlog: ${backlog.source}`,
      backlog.source === '' ? '' : `${open} open`,
      columns,
      backlog.source === ''
        ? [...note('Project này chưa có backlog. Mod đọc backlog/tasks của Backlog.md, hoặc checklist trong BACKLOG.md, TODO.md.', columns), [add]]
        : [
            ...board.flatMap(({ status, kind, tasks }): Row[] => {
              if (tasks.length === 0) return []
              const icon = kind === 'done' ? seg('✓ ', 'ok') : kind === 'active' ? seg('● ', 'run') : seg('○ ', 'dim')
              const isFolded = kind === 'done' && !view.isDoneShown
              const title = line([seg(status, kind === 'active' ? 'run' : 'dim', true)], columns, [seg(`${tasks.length}${kind === 'done' ? (isFolded ? ' ▸' : ' ▾') : ''}`, 'dim')])
              const shown = isFolded ? [] : tasks.slice(0, 40)

              return [
                kind === 'done' ? press(title, columns, { kind: 'view', patch: { isDoneShown: isFolded } }, `column-${status}`) : text(title),
                ...shown.flatMap(one => taskRows(one, view.task === one.id, icon, columns)),
                ...(shown.length > 0 && shown.length < tasks.length ? [text([seg(`  +${tasks.length - shown.length} task`, 'dim')])] : []),
                blank,
              ]
            }),
            ...(backlog.total > backlog.tasks.length ? note(`Chỉ đọc ${backlog.tasks.length} trên ${backlog.total} file.`, columns) : []),
            [add],
          ],
    ),
  ]
}

// The parts one after another, a new row where the next does not fit.
const packed = (parts: readonly Seg[][], columns: number): Row[] => {
  const rows: Seg[][] = []
  for (const part of parts) {
    const last = rows.at(-1)
    if (last !== undefined && segsWidth(last) + 3 + segsWidth(part) <= columns) last.push(seg(' · ', 'dim'), ...part)
    else rows.push([...part])
  }

  return rows.map(one => text(clipSegs(one, columns)))
}

const GAP = 3

// The context window as /context has it: a bar by category, what each colour is,
// then what the session has used.
const contextSection = ({ usage, now }: Model, columns: number): Row[] => {
  if (usage === null) return []
  const { rows, maxTokens, compactsAt, costUsd } = usage
  const shown = rows.filter(one => one.tokens > 0)
  const mark = (one: (typeof rows)[number], words: string): Seg => ({ ...seg(words, one.kind === 'used' ? 'normal' : 'dim'), color: one.color })
  const name = Math.min(columns - 14, Math.max(0, ...shown.map(one => width(one.name))))
  const perRow = Math.max(1, Math.min(3, Math.floor((columns + GAP) / (name + 14 + GAP))))
  const legend = shown.map((one): Seg[] => [
    mark(one, '■ '),
    seg(pad(one.name.toLowerCase(), name), one.kind === 'used' ? 'normal' : 'dim'),
    seg(pad(tokens(one.tokens), 7, 'left'), 'normal', true),
    seg(pad(`${Math.round((one.tokens / Math.max(1, maxTokens)) * 100)}%`, 5, 'left'), 'dim'),
  ])
  const lines = Array.from({ length: Math.ceil(legend.length / perRow) }, (_, at) => legend.slice(at * perRow, (at + 1) * perRow))

  return section('Context', `${tokens(usage.totalTokens) || '0'} / ${tokens(maxTokens)}`, columns, [
    ...(shown.length === 0 ? [] : [text(cellsOf(rows, maxTokens, columns).map(({ row, count }) => mark(row, (row.kind === 'used' ? '█' : '░').repeat(count))))]),
    ...lines.map(group => text(group.flatMap((one, index) => (index === 0 ? one : [seg(' '.repeat(GAP)), ...one])))),
    ...packed(
      [
        ...(costUsd === null ? [] : [[seg(`≈$${costUsd.toFixed(2)}`, 'warn')]]),
        ...usage.rateLimits.map(one => [seg(windowLabel(one), toneOf(one.percentUsed))]),
        [seg('session ', 'dim'), seg(duration(now - usage.startedAt))],
        ...(compactsAt === null ? [] : [[seg(`compact ở ${tokens(compactsAt)}`, 'dim')]]),
      ],
      columns,
    ),
  ])
}

const overview = (model: Model, columns: number): Row[] => {
  const isWide = columns >= WIDE
  const found = alertRows(model, columns)
  const kind = (word: string) => (isWide ? [seg(pad(word, 10), 'dim')] : [])
  const running: Row[] = []
  const add = (icon: string, tone: Tone, word: string, name: string, right: string, tab: Tab) =>
    running.push(press(line([seg(`${icon} `, tone), ...kind(word), seg(name)], columns, [seg(right)]), columns, { kind: 'view', patch: { tab } }, `run-${word}`))

  const skill = runningSkill(model)
  if (skill !== undefined) {
    const { index, total } = stepOf(skill)
    add('◐', 'run', 'skill', skill.name, total > 0 ? stepLabel(skill, index, total) : elapsed(skill, model.now), 'skills')
  }
  const flowRun = model.workflows.findLast(one => one.status === 'running')
  if (flowRun !== undefined) {
    const phases = phaseStats(flowRun)
    const index = phases.findLastIndex(one => one.status === 'running')
    const phase = phases[index]
    add('◐', 'run', 'workflow', phase === undefined ? flowRun.name : `${flowRun.name}: ${phase.name} ${phase.done}/${phase.total} agent`, `phase ${Math.max(1, index + 1)}/${phases.length || 1}`, 'workflow')
  }
  const live = runningAgents(model)
  if (live.length > 0) add('◐', 'run', 'agent', live.map(one => one.name).join(', '), `${live.length} running`, 'agents')
  const steps = pipeline(model.skills).slice(-6)
  const lines = changedLines(model.repos)
  const shouldReview = model.reviewLines > 0 && lines > model.reviewLines && !model.session.hasReviewed
  const review = button('/code-review', { kind: 'fill', text: '/code-review' }, 'next-review')
  const reason = `Diff ${lines} dòng, nên review trước khi tạo MR`
  const recent = model.chat.slice(-4)
  const tasks = columnsOf(model.backlog).flatMap(one => (one.kind === 'done' ? [] : one.tasks.map(task => ({ task, isActive: one.kind === 'active' }))))
  const past = summarize(model.runs).slice(0, 3)

  return [
    ...(found.length > 0 ? section('Alerts', `${alerts(model).length} open`, columns, found, 'warn') : []),
    ...planSection(model, columns, true),
    ...section(
      'Running',
      model.session.turn > 0 ? `turn ${model.session.turn}${model.session.isWorking ? ` · ${duration(model.now - model.session.turnStartedAt)}` : ''}` : '',
      columns,
      running.length > 0
        ? running
        : [text(line([seg(model.session.isWorking ? '◐ ' : '○ ', model.session.isWorking ? 'run' : 'dim'), seg(model.session.isWorking ? 'Claude đang làm, chưa gọi skill, workflow hay agent' : 'Đang rảnh', 'dim')], columns))],
      'dim',
      model.session.isWorking || running.length > 0,
    ),
    ...contextSection(model, columns),
    // One repo alone is in the header already.
    ...(model.repos.length > 1 || model.files.length > 0
      ? section('Workspace', `${model.repos.length} repo · ${model.others.length + 1} session`, columns, [
          ...(model.repos.length > 1 ? orderRepos(model.repos).slice(0, 4) : []).map(({ repo }) =>
            press(
              line(
                [seg(repo.edits > 0 ? '● ' : '○ ', repo.edits > 0 ? 'run' : 'dim'), seg(isWide ? pad(repo.name, 24) : repo.name), ...(isWide ? [seg(` ${repo.branch}`, 'info')] : [])],
                columns,
                diffOf(repo),
              ),
              columns,
              { kind: 'view', patch: { tab: 'workspace' } },
              `repo-${repo.root}`,
            ),
          ),
          ...model.files.slice(0, 4).map(one =>
            text(line([seg(one.isEdit ? 'E ' : 'R ', one.isEdit ? 'warn' : 'dim'), seg(one.path.split('/').at(-1) ?? one.path, 'dim')], columns, [seg(hour(one.at), 'dim')])),
          ),
        ])
      : []),
    ...(steps.length > 0
      ? section(
          'Skill pipeline',
          `${model.skills.length}/${pipeline(model.skills).length}`,
          columns,
          steps.map(({ skill: one, name, index }) => {
            const status = one?.status ?? 'pending'
            const count = one === null ? 'planned' : one.steps.length > 0 ? countOf(one) : elapsed(one, model.now)
            const segs = line([seg(`${ICON[status]} `, TONE[status]), seg(name, one === null ? 'dim' : 'normal')], columns, [seg(count, 'dim')])

            return one === null ? text(segs) : press(segs, columns, { kind: 'view', patch: { tab: 'skills', open: `skill:${one.id}` } }, `pipe-${index}`)
          }),
        )
      : []),
    ...(tasks.length > 0
      ? section(
          'Backlog',
          `${tasks.length} open`,
          columns,
          tasks.slice(0, 3).map(({ task, isActive }) =>
            press(
              line([seg(isActive ? '● ' : '○ ', isActive ? 'run' : 'dim'), ...(isWide ? [seg(pad(task.id, 10), 'dim')] : []), seg(task.title)], columns, task.priority === 'high' ? [seg('high', 'warn')] : []),
              columns,
              { kind: 'view', patch: { tab: 'plan', task: task.id } },
              `next-${task.id}`,
            ),
          ),
        )
      : []),
    ...(recent.length > 0
      ? section(
          'Chat',
          `${recent.length} gần nhất`,
          columns,
          recent.map((one, at) => {
            const index = model.chat.length - recent.length + at

            return press(messageLine(one, columns), columns, { kind: 'view', patch: { tab: 'history', history: 'chat', message: index } }, `recent-${index}`)
          }),
        )
      : []),
    ...(past.length > 0
      ? section(
          'Runs',
          'lần gần nhất',
          columns,
          past.map(one =>
            press(
              line([seg('✓ ', 'ok'), ...(isWide ? [seg(pad(one.kind, 10), 'dim')] : []), seg(one.name)], columns, [seg(duration(one.last)), ...(isWide ? [seg(`  avg ${duration(one.average)}`, 'dim')] : [])]),
              columns,
              { kind: 'view', patch: { tab: 'history', history: 'runs' } },
              `past-${one.kind}-${one.name}`,
            ),
          ),
        )
      : []),
    ...(shouldReview
      ? section(
          'Next action',
          '',
          columns,
          width(reason) + 16 <= columns ? [withButton([seg(reason)], review, columns)] : [...wrap(reason, columns).map(one => text([seg(one)])), [review]],
        )
      : []),
  ]
}

const messageLine = (one: Message, columns: number, right: Seg[] = []) =>
  line(
    [
      ...(columns >= WIDE ? [seg(pad(hour(one.at), 7), 'dim')] : []),
      seg(pad(one.who, 8), one.who === 'You' ? 'info' : 'run', true),
      seg(flat(one.text)),
    ],
    columns,
    right,
  )

const workspace = (model: Model, columns: number): Row[] => {
  const isWide = columns >= WIDE
  const all = orderRepos(model.repos)
  const trees = all.filter(one => one.repo.parent !== '').length
  const rows = all.flatMap(({ repo, isNested }): Row[] => {
    const indent = isNested ? '  ' : ''
    const isActive = repo.edits > 0
    const diff = repo.files > 0 ? `+${repo.added} -${repo.removed} · ${repo.files} file` : repo.files < 0 ? 'chưa đo diff' : 'clean'
    const tags = [repo.isHome ? 'home' : '', repo.isPinned ? 'pinned' : '', isActive || repo.reads === 0 ? '' : 'chỉ đọc'].filter(Boolean)
    const detail = [...(isWide ? [] : [repo.branch]), diff, ...tags].filter(Boolean).join(' · ')

    return [
      text(
        line(
          [seg(`${indent}${isActive ? '●' : '○'} `, isActive ? 'run' : 'dim'), seg(repo.name, 'normal', !isNested)],
          columns,
          isWide ? [seg(clip(repo.branch, 34), 'info')] : [],
        ),
      ),
      text(line([seg(`${indent}  ${detail}`, 'dim')], columns, [seg(`R ${repo.reads}  E ${repo.edits}`, isActive ? 'normal' : 'dim')])),
    ]
  })
  const roots = new Map(model.repos.map(one => [one.root, one.name]))
  const sessions: OtherSession[] = [
    { id: model.session.id, name: model.repos.find(one => one.isHome)?.name ?? 'session', state: 'Session này', startedAt: model.session.turnStartedAt, at: model.now },
    ...model.others,
  ]

  const mapped = model.repos.find(one => one.root === model.atlas.root)
  const map: Row[] =
    mapped === undefined || model.atlas.files === 0
      ? []
      : section(`Code map: ${mapped.name}`, `${model.atlas.files} file`, columns, [[{ segs: [], map: { root: mapped.root, rows: heightOf(model.atlas.files, columns) } }]], 'dim', isLive(model))

  return [
    ...map,
    ...section('Workspace', `${all.length - trees} repo · ${trees} worktree`, columns, [
      ...(rows.length > 0 ? rows : note('Chưa đụng tới repo nào.', columns)),
      ...(all.some(one => one.repo.files < 0) ? note('Diff chỉ đo ở repo của session và repo ghim bằng /mc add. Repo tự khai báo filter thì không đo.', columns) : []),
      [button('+ Add repo', { kind: 'fill', text: '/mc add ' }, 'add-repo')],
    ]),
    ...(model.files.length > 0
      ? section(
          'Recent files',
          '',
          columns,
          model.files.slice(0, 6).map(one => {
            const name = one.path.split('/').at(-1) ?? one.path
            const right = isWide ? [seg(`${pad(roots.get(one.root) ?? '', 24)} ${hour(one.at)}`, 'dim')] : [seg(hour(one.at), 'dim')]

            return text(line([seg(one.isEdit ? 'E ' : 'R ', one.isEdit ? 'warn' : 'info'), seg(name)], columns, right))
          }),
        )
      : []),
    ...section(
      'Sessions',
      `${sessions.length} đang mở`,
      columns,
      sessions.map(one => {
        const isWaiting = one.state.startsWith('Waiting')

        return text(
          line(
            [seg(isWaiting ? '! ' : '● ', isWaiting ? 'warn' : 'dim'), seg(isWide ? `${pad(one.name, 24)} ` : `${one.name} `), seg(one.state, 'dim')],
            columns,
            one.startedAt > 0 ? [seg(duration(model.now - one.startedAt), 'dim')] : [],
          ),
        )
      }),
    ),
  ]
}

const history = (model: Model, columns: number): Row[] => {
  const top = [switcher([['chat', 'Chat'], ['runs', 'Runs'], ['resume', 'Resume']] as const, model.view.history, id => ({ history: id })), blank]
  if (model.view.history === 'chat') {
    // The newest 40, oldest first; an opened message stays where it was.
    const start = Math.max(0, model.chat.length - 40)
    const rows = model.chat.slice(start).flatMap((one, at): Row[] => {
      const index = start + at
      const isOpen = model.view.message === index
      const head = press(messageLine(one, columns, [seg(isOpen ? '▾' : '▸', 'dim')]), columns, { kind: 'view', patch: { message: isOpen ? -1 : index } }, `message-${index}`)
      if (!isOpen) return [head]
      const indent = columns >= WIDE ? 15 : 2

      return [head, ...wrap(one.text, columns - indent, 60).map(words => text([seg(' '.repeat(indent)), seg(words)])), blank]
    })

    return [...top, ...section('Chat', `${model.chat.length} message`, columns, rows.length > 0 ? rows : note('Chưa có message nào.', columns))]
  }

  if (model.view.history === 'resume') {
    // Each saved session of this project; the button types its resume into the prompt, and the person sends it.
    // Text on the left; on the right the time, then the Resume button. The time keeps its room, so the title is what gets cut.
    const rows = model.resumable.flatMap((one): Row[] => {
      const title = seg(one.title === '' ? one.id.slice(0, 8) : one.title, one.title === '' ? 'dim' : 'normal')
      const when = seg(`${day(one.at)} ${hour(one.at)}`, 'dim')
      const action = button('Resume', { kind: 'fill', text: `/resume ${one.id}` }, `resume-${one.id}`)
      const room = Math.max(0, columns - segsWidth(action.segs) - width(when.text) - 3)
      const start = clipSegs([title], room)

      return [[{ segs: [...start, seg(' '.repeat(Math.max(1, room - segsWidth(start) + 1))), when, seg('  ')] }, action]]
    })

    return [
      ...top,
      ...section('Resume', `${model.resumable.length} session`, columns, rows.length > 0 ? rows : note('Project này chưa có session nào đã lưu.', columns)),
      ...(rows.length > 0 ? note('Bấm Resume sẽ điền /resume vào ô nhập; nhấn Enter để mở.', columns) : []),
    ]
  }

  const isWide = columns >= WIDE
  const all = summarize(model.runs).slice(0, 12)
  const cells = (icon: Seg, type: string, name: Seg, last: string, average: string, diff: Seg) =>
    text(
      line([icon, ...(isWide ? [seg(pad(type, 10), 'dim')] : []), name], columns, [
        seg(pad(last, 8, 'left')),
        ...(isWide ? [seg(pad(average, 9, 'left'), 'dim')] : []),
        { ...diff, text: pad(diff.text, 7, 'left') },
      ]),
    )
  const bars = all.find(one => one.kind === 'workflow') ?? all.find(one => one.count > 1)
  const same = bars === undefined ? [] : model.runs.filter(one => one.kind === bars.kind && one.name === bars.name).slice(-6).reverse()
  const longest = Math.max(1, ...same.map(one => one.ms))
  const room = Math.max(4, columns - 21)

  return [
    ...top,
    ...section(
      'Runs',
      'so với trung bình',
      columns,
      all.length === 0
        ? note('Chưa có lần chạy nào được ghi lại.', columns)
        : [
            cells(seg('  '), 'Type', seg('Name', 'dim'), 'Last', 'Avg', seg('Diff', 'dim')),
            ...all.map(one =>
              cells(
                seg('✓ ', 'ok'),
                one.kind,
                seg(one.name),
                duration(one.last),
                duration(one.average),
                one.percent === null ? seg('') : seg(`${one.percent > 0 ? '+' : ''}${one.percent}%`, one.percent > 10 ? 'warn' : one.percent < 0 ? 'ok' : 'dim'),
              ),
            ),
          ],
    ),
    ...(bars === undefined || same.length < 2
      ? []
      : section(
          `${bars.kind} ${bars.name}`,
          `${bars.count} run · avg ${duration(bars.average)}`,
          columns,
          same.map(one =>
            text(line([seg(`${day(one.at)}  `, 'dim'), seg('█'.repeat(Math.max(1, Math.round((one.ms / longest) * room))), 'ok')], columns, [seg(duration(one.ms))])),
          ),
        )),
  ]
}

// A row of a list that opens in place: `▸ name` folded, `▾ name` with its details under it.
type Listed = { key: string; id: string; name: string; set: string; description: string; path: string; body?: string }

const listRows = (items: readonly Listed[], columns: number, open: string, right: (item: Listed) => Seg[], detail: (item: Listed) => Row[], closed = ''): Row[] =>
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

const GROUP = 60

// A long list in groups, one per plugin, one open at a time: a drawing holds only
// so much. A plugin with very many is split. An open item keeps its group open.
const groupRows = (items: readonly Listed[], columns: number, open: string, prefix: string, right: (item: Listed) => Seg[], detail: (item: Listed) => Row[], isUsed: (item: Listed) => boolean): Row[] =>
  [...new Set(items.map(one => one.set))].flatMap((set): Row[] => {
    const all = items.filter(one => one.set === set)
    const parts = Math.ceil(all.length / GROUP)

    return Array.from({ length: parts }, (_, at) => all.slice(at * GROUP, (at + 1) * GROUP)).flatMap((part, at): Row[] => {
      const key = `${prefix}-set:${set}#${at}`
      const isOpen = open === key || part.some(one => one.key === open)
      const used = part.filter(isUsed).length
      const head = press(
        line(
          [seg(isOpen ? '▾ ' : '▸ ', 'dim'), seg(set === '' ? 'Của bạn' : set, 'info', true), seg(parts > 1 ? ` ${at + 1}/${parts}` : '', 'dim')],
          columns,
          [seg(`${used > 0 ? `${used} đã dùng · ` : ''}${part.length}`, 'dim')],
        ),
        columns,
        { kind: 'view', patch: { open: isOpen ? '' : key } },
        `open-${key}`,
      )

      return isOpen ? [head, ...listRows(part, columns, open, right, detail, key), blank] : [head]
    })
  })

const infoRows = (item: Listed, columns: number): Row[] => [
  ...wrap(item.description || 'Không có mô tả.', columns - 4).map(one => text([seg(`    ${one}`, item.description === '' ? 'dim' : 'normal')])),
  text(line([seg(`    ${shortPath(item.path, columns - 4)}`, 'dim')], columns)),
]

// The steps a skill reported when it ran in this session.
const stepRows = (skill: Skill, now: number, columns: number): Row[] => {
  const { total } = stepOf(skill)
  if (total === 0) return [text(line([seg('    Đã dùng, skill này không liệt kê step.', 'dim')], columns))]

  return skill.steps.map((step, at) => {
    const icon = step.isInferred && step.status !== 'pending' ? seg('≈ ', 'warn') : step.status === 'done' ? seg('● ', 'info') : seg(`${ICON[step.status]} `, TONE[step.status])
    const time = step.startedAt === 0 ? '' : elapsed(step, now)

    return text(
      line([seg('    '), icon, seg(pad(String(at + 1), 3), 'dim'), seg(step.title, step.status === 'pending' ? 'dim' : 'normal', step.status === 'running')], columns, time === '' ? [] : [seg(time, 'dim')]),
    )
  })
}

// The skills on disk, then any the session used that no file was found for.
const skillsTab = (model: Model, columns: number): Row[] => {
  const known = new Set(model.skillCatalog.map(one => one.id))
  const items: Listed[] = [
    ...model.skillCatalog.map(one => ({ key: `skill:${one.id}`, id: one.id, name: one.name, set: one.set, description: one.description, path: one.path })),
    ...[...new Set(model.skills.map(one => one.id))]
      .filter(id => !known.has(id))
      .flatMap((id): Listed[] => {
        const used = model.skills.findLast(one => one.id === id)

        return used === undefined ? [] : [{ key: `skill:${id}`, id, name: used.name, set: used.set, description: '', path: 'Không thấy file của skill này trên máy' }]
      }),
  ]
  const usedOf = (id: string) => model.skills.findLast(one => one.id === id)
  const usedCount = items.filter(one => usedOf(one.id) !== undefined).length
  const running = runningSkill(model)
  const { current, index, total } = running === undefined ? { current: null, index: -1, total: 0 } : stepOf(running)
  const main = model.agents.find(one => one.id === 'main')

  return [
    ...section(
      'Skills',
      `${items.length} có sẵn · ${usedCount} đã dùng`,
      columns,
      items.length === 0
        ? note('Không tìm thấy skill nào trên máy.', columns)
        : groupRows(
            items,
            columns,
            model.view.open,
            'skill',
            item => {
              const used = usedOf(item.id)

              return used === undefined ? [] : [seg(`${ICON[used.status]} `, TONE[used.status]), seg(used.steps.length > 0 ? countOf(used) : 'đã dùng', 'dim')]
            },
            item => {
              const used = usedOf(item.id)

              return [...infoRows(item, columns), ...(used === undefined ? [] : stepRows(used, model.now, columns))]
            },
            item => usedOf(item.id) !== undefined,
          ),
      'dim',
      running !== undefined,
    ),
    ...(current === null
      ? []
      : section('Current step', `${index + 1}/${total} · ${elapsed(current, model.now)}`, columns, [
          ...wrap(current.title, columns).map(one => text([seg(one)])),
          ...(main === undefined || main.lastTool === '' ? [] : [text(line([seg(`Last tool: ${main.lastTool}`, 'dim')], columns))]),
        ])),
    ...section('Step status', '', columns, [
      text(line([seg('● ', 'info'), seg('Reported: Claude tự báo step')], columns)),
      text(line([seg('≈ ', 'warn'), seg('Inferred: mod suy ra, có thể lệch')], columns)),
    ]),
  ]
}

const workflowTab = (model: Model, columns: number): Row[] => {
  const run = latestWorkflow(model)
  if (run === undefined) return section('Workflow', '', columns, note('Session này chưa chạy workflow nào.', columns))
  const isWide = columns >= WIDE
  const phases = phaseStats(run)
  const perRow = isWide ? Math.min(4, Math.max(1, phases.length)) : 2
  const size = Math.floor((columns - (perRow - 1)) / perRow)
  const strips: Row[] = []
  for (let at = 0; at < phases.length; at += perRow) {
    const group = phases.slice(at, at + perRow)
    const cells = (draw: (phase: (typeof phases)[number]) => Seg) =>
      text(group.flatMap((phase, index) => [...(index === 0 ? [] : [seg(' ')]), { ...draw(phase), text: pad(draw(phase).text, size) }]))
    strips.push(
      cells(phase => moving(seg('━'.repeat(size), TONE[phase.status]), phase.status === 'running' ? 'forth' : undefined)),
      cells(phase => seg(`${ICON[phase.status]} ${phase.isInferred ? '≈ ' : ''}${phase.name}`, 'normal', true)),
      cells(phase => seg(phase.total === 0 ? phase.status : `${phase.done}/${phase.total} · ${elapsed(phase, model.now)}`, 'dim')),
    )
  }
  const live = run.agents.filter(one => one.status === 'running').length
  const current = phases.findLastIndex(one => one.status === 'running')
  const where = run.status === 'running' ? `Phase ${Math.max(1, current + 1)}/${phases.length || 1}` : run.status === 'done' ? 'Done' : 'Failed'
  const flags = flagsOf(model)
  const { diagram } = model.view
  const drawn =
    diagram === 'timeline'
      ? timeline(run, flags, model.now, columns)
      : diagram === 'flow'
        ? isWide ? flow(run, flags, model.now, columns) : flowList(run, flags, model.now, columns)
        : isWide ? sequence(run, model.now, columns) : sequenceList(run, model.now, columns)

  return [
    ...section(run.name, `${run.id.startsWith('wf_') ? `${run.id} · ` : ''}${elapsed(run, model.now)}`, columns, [
      ...strips,
      ...wrap(`${where} · ${run.agents.length - live} agent done · ${live} running`, columns).map(one => text([seg(one)])),
    ], 'dim', run.status === 'running'),
    switcher([['timeline', 'Timeline'], ['flow', 'Flow'], ['sequence', 'Sequence']] as const, diagram, id => ({ diagram: id })),
    blank,
    ...drawn.map(text),
    blank,
  ]
}

const agentsTab = (model: Model, columns: number): Row[] => {
  const live = runningAgents(model)
  const over = model.agents.filter(one => one.status !== 'running' && one.id !== 'main')
  const found = new Map(alerts(model).map(one => [one.agentId, one]))
  const main = found.get('main')
  const isWide = columns >= WIDE
  const items: Listed[] = model.agentCatalog.map(one => ({ key: `agent:${one.id}`, id: one.id, name: one.name, set: one.set, description: one.description, path: one.path }))
  const ran = (id: string) => model.agents.filter(one => one.type === id && one.id !== 'main').length
  const rows = [...live]
    .sort((a, b) => Number(found.has(b.id)) - Number(found.has(a.id)))
    .slice(0, 20)
    .flatMap((one): Row[] => {
      const alert = found.get(one.id)
      const right = [...(isWide && one.tokens > 0 ? [seg(`${tokens(one.tokens)}  `, 'dim')] : []), seg(elapsed(one, model.now))]
      const icon = alert === undefined ? seg('◐ ', 'run') : seg(alert.kind === 'Retry loop' ? '↻ ' : '! ', 'warn')

      return [
        press(line([icon, seg(one.name, 'normal', true)], columns, right), columns, { kind: 'agent', id: one.id }, `agent-${one.id}`),
        ...(one.origin === '' && one.type === '' ? [] : [text(line([seg(`  ${one.origin || one.type}`, 'dim')], columns))]),
        ...(alert !== undefined
          ? [text(line([seg(`  ${alert.kind} · ${alert.text.slice(one.name.length + 2)}`, 'warn')], columns))]
          : one.lastTool === '' ? [] : [text(line([seg(`  ${one.lastTool}`)], columns))]),
        blank,
      ]
    })

  return [
    ...(main === undefined ? [] : section('Main', '', columns, [text(line([seg('! ', 'warn'), seg(main.kind, 'warn', true), seg(` ${main.text}`)], columns))])),
    ...section('Running agents', `${live.length} running · ${over.length} done`, columns, rows.length > 0 ? rows.slice(0, -1) : note('Không có agent nào đang chạy.', columns), 'dim', live.length > 0),
    ...section(
      'Agent có sẵn',
      `${items.length}`,
      columns,
      items.length === 0
        ? note('Không tìm thấy agent nào trên máy.', columns)
        : groupRows(
            items,
            columns,
            model.view.open,
            'agent',
            item => (ran(item.id) > 0 ? [seg(`${ran(item.id)} lần`, 'dim')] : []),
            item => infoRows(item, columns),
            item => ran(item.id) > 0,
          ),
    ),
  ]
}

const rulesTab = (model: Model, columns: number): Row[] => [
  ...section(
    'Rules',
    `${model.rules.length} file tìm thấy`,
    columns,
    model.rules.length === 0
      ? note('Không thấy file CLAUDE.md hay rule nào.', columns)
      : listRows(
          model.rules.map((one): Listed => ({ key: `rule:${one.path}`, id: one.path, name: one.path, set: one.kind, description: '', path: '', body: one.body ?? '' })),
          columns,
          model.view.open,
          item => [seg(item.set, 'dim')],
          item =>
            item.body === undefined || item.body.trim() === ''
              ? [text([seg('  File trống.', 'dim')])]
              : item.body.split('\n').flatMap(one => wrap(one === '' ? ' ' : one, columns - 2)).map(one => text([seg(`  ${one}`, 'dim')])),
        ),
  ),
  ...section(
    'Hooks by event',
    'đã cấu hình',
    columns,
    model.hooks.length === 0
      ? note('Chưa có hook nào trong settings.', columns)
      : model.hooks.flatMap(one => [
          text(line([seg('● ', 'info'), seg(one.event, 'normal', true)], columns, [seg(`${one.commands.length}`, 'dim')])),
          text(line([seg(`  ${one.commands.join(', ')}`, 'dim')], columns)),
        ]),
  ),
  ...note('Danh sách đọc từ file trên máy. Mod không theo dõi từng lần hook chạy.', columns),
  blank,
]

const DRAW: Record<Tab, (model: Model, columns: number) => Row[]> = {
  overview,
  plan: planTab,
  workspace,
  history,
  skills: skillsTab,
  workflow: workflowTab,
  agents: agentsTab,
  rules: rulesTab,
}

// The head stays while the body scrolls under it.
export const headRows = (model: Model, columns: number): Row[] => {
  const size = Math.max(28, columns)

  return [...header(model, size), ...tabs(model, size), blank]
}

export const bodyRows = (model: Model, columns: number): Row[] => {
  const size = Math.max(28, columns)

  return DRAW[model.view.tab](model, size)
}

export const rowWidth = (row: Row) => row.reduce((sum, one) => sum + segsWidth(one.segs), 0)

const planStep = (model: Model) => {
  const { current, done, total } = progress(model.plan.steps)

  return current === null ? null : { title: current.title, done, total }
}

// Something is going on, so what stands for it may move; at rest nothing does.
export const isLive = (model: Model) => model.session.isWorking || hasNews(model)

// Above the prompt there is room for a glance: where the work is, the model, how
// far the plan got, what goes on now, and the tabs. Always as many rows, so the prompt
// does not jump.
export const MINI_ROWS = 5
export const EXPANDED_ROWS = 24

const nowLine = (model: Model): { left: Seg[]; right: Seg[] } => {
  const [alert] = alerts(model)
  if (alert !== undefined) {
    const more = alerts(model).length - 1

    return { left: [seg('! ', 'warn', true), seg(`${alert.kind} `, 'warn'), seg(model.agents.find(one => one.id === alert.agentId)?.name ?? '')], right: more > 0 ? [seg(`+${more} alert`, 'warn')] : [] }
  }
  const run = model.workflows.findLast(one => one.status === 'running')
  if (run !== undefined) {
    const phases = phaseStats(run)
    const index = phases.findLastIndex(one => one.status === 'running')

    return { left: [seg('◐ ', 'run'), seg('workflow ', 'dim'), seg(phases[index]?.name ?? run.name)], right: [seg(`phase ${Math.max(1, index + 1)}/${phases.length || 1}`, 'dim')] }
  }
  const live = runningAgents(model)
  if (live.length > 0) return { left: [seg('◐ ', 'run'), seg('agent ', 'dim'), seg(live.map(one => one.name).join(', '))], right: [seg(`${live.length} running`, 'dim')] }
  const skill = runningSkill(model)
  if (skill !== undefined) {
    const { index, total } = stepOf(skill)

    return { left: [seg('◐ ', 'run'), seg('skill ', 'dim'), seg(skill.name)], right: total > 0 ? [seg(stepLabel(skill, index, total), 'dim')] : [] }
  }
  const [file] = model.files
  if (file !== undefined) {
    return { left: [seg(file.isEdit ? 'E ' : 'R ', file.isEdit ? 'warn' : 'info'), seg(file.path.startsWith(`${file.root}/`) ? file.path.slice(file.root.length + 1) : file.path)], right: [seg(hour(file.at), 'dim')] }
  }

  return { left: [seg('Chưa đụng file nào', 'dim')], right: [] }
}

export const miniRows = (model: Model, columns: number): Row[] => {
  const size = Math.max(28, columns)
  const { session } = model
  const home = model.repos.find(one => one.isHome)
  const name = (home?.name ?? session.cwd.split('/').at(-1)) || 'session'
  const branch = home === undefined || home.branch === '' ? [] : [seg(`  ⑂ ${home.branch}`, 'info')]
  const { current, done, total } = progress(model.plan.steps)
  const turn = session.isWorking ? `turn ${session.turn} · ${duration(model.now - session.turnStartedAt)}` : session.turn > 0 ? `idle · ${session.turn} turn` : 'idle'
  const plan =
    total === 0
      ? line([seg('Plan ', 'dim'), seg(session.goal === '' ? 'chưa có' : session.goal, session.goal === '' ? 'dim' : 'normal')], size, [seg(turn, 'dim')])
      : line([seg('Plan ', 'dim'), moving(seg(bar(done, total, size >= WIDE ? 14 : 8), 'info'), current === null ? undefined : 'shine'), seg(` ${done}/${total} `, 'dim'), seg(current?.title ?? 'xong', current === null ? 'ok' : 'normal')], size, [seg(turn, 'dim')])
  const now = nowLine(model)
  const isNamed = TABS.reduce((sum, one) => sum + width(one.label) + 2, -2) <= size

  return [
    text(line([isLive(model) ? seg('◐ ', 'run') : seg('○ ', 'dim'), seg(name, 'normal', true), ...branch], size, home === undefined || home.branch === '' ? [] : diffOf(home))),
    text(engineLine(model, size, size >= WIDE ? 'Model ' : '')),
    text(plan),
    text(line(now.left, size, now.right)),
    TABS.flatMap(({ id, label, letter }, index): Item[] => [
      ...(index === 0 ? [] : [{ segs: [seg('  ')] }]),
      { segs: [seg(isNamed ? label : letter, id === model.view.tab ? 'run' : 'dim', id === model.view.tab)], action: { kind: 'view', patch: { tab: id, isExpanded: true } }, key: `tab-${id}` },
    ]),
  ]
}

// A tab opened above the prompt: rows are few there, so the header stays away.
export const expandedRows = (model: Model, columns: number): Row[] => {
  const size = Math.max(28, columns)

  return [[button('▴ Thu gọn', { kind: 'view', patch: { isExpanded: false } }, 'collapse')], ...tabs(model, size), blank, ...bodyRows(model, columns)]
}

export const hasNews = (model: Model) =>
  runningSkill(model) !== undefined || model.workflows.some(one => one.status === 'running') || runningAgents(model).length > 0 || alerts(model).length > 0

export const bandLine = (model: Model, columns: number): Seg[] | null => {
  const step = planStep(model)
  if (!hasNews(model) && step === null) return null
  const isWide = columns >= WIDE
  const parts: Seg[][] = []
  if (step !== null) parts.push([seg('◐ ', 'run'), seg(clip(step.title, isWide ? 40 : 18)), seg(` ${step.done + 1}/${step.total}`, 'dim')])
  const skill = runningSkill(model)
  if (skill !== undefined) {
    const { index, total } = stepOf(skill)
    parts.push([seg('◐ ', 'run'), seg(clip(skill.name, isWide ? 32 : 18)), ...(total > 0 ? [seg(` ${stepLabel(skill, index, total)}`, 'dim')] : [])])
  }
  const run = model.workflows.findLast(one => one.status === 'running')
  if (run !== undefined) {
    const phases = phaseStats(run)
    parts.push([seg('◐ ', 'run'), seg(clip(run.name, 20)), seg(` phase ${Math.max(1, phases.findLastIndex(one => one.status === 'running') + 1)}/${phases.length || 1}`, 'dim')])
  }
  const live = runningAgents(model).length
  if (live > 0 && isWide) parts.push([seg(`${live} agent`)])
  const count = alerts(model).length
  const alert = count > 0 ? [seg(`! ${count} alert${count > 1 ? 's' : ''} `, 'warn', true)] : []

  return line(parts.flatMap((one, index) => (index === 0 ? one : [seg('  '), ...one])), columns, [...alert, seg('/mc', 'dim')])
}

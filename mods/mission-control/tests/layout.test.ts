import { expect, test } from 'claude-code/testing'

import { newAgent } from '../hooks/agents'
import { EMPTY_BACKLOG } from '../hooks/backlog'
import { EMPTY_SESSION, EMPTY_VIEW } from '../hooks/observe'
import { startSkill } from '../hooks/skills'
import { bandLine, bodyRows, expandedRows, headRows, MINI_ROWS, miniRows, rowWidth, TABS } from '../hooks/view'
import type { Model } from '../hooks/view'
import { applyJournal, startWorkflow } from '../hooks/workflow'
import { newRepo } from '../hooks/workspace'

const LONG = 'một cái tên rất dài để thử cắt chữ 日本語 🚀 và còn dài nữa cho chắc ăn vượt quá mọi độ rộng của pane'
const AT = 1_000_000

export const full = (): Model => {
  const journal = Array.from({ length: 14 }, (_, index) =>
    JSON.stringify({ type: 'started', agentId: `w${index}`, label: index === 3 ? LONG : `finder ${index}`, phase: index < 3 ? 'Scan' : 'Verify each finding' }),
  )
  const run = applyJournal(
    startWorkflow('c', LONG, `export const meta = { name: 'review-changes', phases: [{ title: 'Scan' }, { title: 'Verify each finding' }, { title: 'Report' }] }`, AT - 90000),
    [...journal, ...[0, 1, 2, 4].map(index => JSON.stringify({ type: 'result', agentId: `w${index}` }))].join('\n'),
    AT - 60000,
  )
  const agent = (id: string, patch = {}) => ({ ...newAgent({ id, name: `${id} ${LONG}`, type: 'Explore', origin: 'skill: x', runId: '' }, AT - 200000), lastAt: AT, tokens: 51000, lastTool: LONG, ...patch })

  return {
    session: { ...EMPTY_SESSION, id: 's', cwd: '/repo/home', goal: LONG, turn: 4, turnStartedAt: AT - 5000, isWorking: true },
    skills: startSkill(startSkill([], 'kit:first', `1. ${LONG}\n2. Hai`, AT - 9000), 'kit:second', '1. Một\n2. Hai\nkit:third', AT - 5000),
    workflows: [run],
    agents: [agent('main', { permission: `Bash ${LONG}` }), agent('a', { lastAt: AT - 200000 }), agent('b', { errorKey: LONG, errorCount: 3 }), agent('c', { status: 'done', endedAt: AT })],
    rules: [{ path: LONG, kind: 'Project' }],
    hooks: [{ event: 'PreToolUse', commands: [LONG] }],
    repos: [{ ...newRepo('/repo/home', '/repo/home/.git', AT), isHome: true, branch: LONG, added: 500, files: 3, edits: 1 }, newRepo(`/repo/${LONG}`, '/repo/home/.git', AT)],
    files: [{ path: `/repo/home/${LONG}`, root: '/repo/home', isEdit: true, at: AT }],
    plan: { goal: LONG, steps: [{ title: LONG, status: 'done', note: LONG }, { title: 'Hai', status: 'in_progress' }, ...Array.from({ length: 8 }, (_, index) => ({ title: `Bước ${index} ${LONG}`, status: 'pending' as const }))] },
    backlog: {
      source: 'backlog/tasks',
      statuses: ['To Do', 'In Progress', 'Done'],
      total: 9,
      tasks: ['To Do', 'In Progress', 'Done', 'Blocked'].map((status, index) => ({
        id: `TASK-${index}`, title: LONG, status, priority: 'high', ordinal: null, description: `${LONG}\n${LONG}`, checks: [{ text: LONG, isDone: true }], path: `backlog/tasks/${LONG}.md`,
      })),
    },
    atlas: { root: '/repo/home', files: 40 },
    chat: [{ who: 'You', text: LONG, at: AT }, { who: 'Claude', text: `${LONG}\n\n${LONG}`, at: AT }],
    runs: [1, 2, 3].map(index => ({ kind: 'workflow' as const, name: LONG, ms: index * 60000, at: AT })),
    others: [{ id: 'o', name: LONG, state: 'Waiting: permission', startedAt: AT - 1000, at: AT }],
    view: { ...EMPTY_VIEW, message: 1, task: 'TASK-1', isDoneShown: true },
    now: AT,
    limits: { stalledMs: 120000, stalledShellMs: 600000, retryCount: 3 },
    reviewLines: 300,
  }
}

test('no row of any tab is wider than the pane, and no row breaks a line', () => {
  for (const columns of [28, 36, 50, 71, 72, 100, 160]) {
    for (const { id } of TABS) {
      for (const diagram of ['timeline', 'flow', 'sequence'] as const) {
        for (const history of ['chat', 'runs'] as const) {
          const model = full()
          const shown = { ...model, view: { ...model.view, tab: id, diagram, history } }
          for (const row of [...headRows(shown, columns), ...expandedRows(shown, columns)]) {
            if (rowWidth(row) > columns) throw new Error(`${id}/${diagram}/${history} at ${columns}: ${rowWidth(row)} cells: ${row.flatMap(one => one.segs.map(part => part.text)).join('')}`)
            expect(row.some(one => one.segs.some(part => part.text.includes('\n')))).toBe(false)
          }
        }
      }
      expect(bandLine(full(), columns)?.reduce((sum, one) => sum + one.text.length, 0)).toBeDefined()
    }
  }
})

test('an empty session draws every tab', () => {
  const model = full()
  const empty: Model = { ...model, session: EMPTY_SESSION, skills: [], workflows: [], agents: [], rules: [], hooks: [], repos: [], files: [], chat: [], plan: { goal: null, steps: [] }, backlog: EMPTY_BACKLOG, atlas: { root: '', files: 0 }, runs: [], others: [] }
  for (const { id } of TABS) expect(bodyRows({ ...empty, view: { ...EMPTY_VIEW, tab: id } }, 50).length).toBeGreaterThan(1)
  expect(bandLine(empty, 80)).toBe(null)
})

test('two buttons never share a key', () => {
  for (const { id } of TABS) {
    const model = full()
    const shown = { ...model, view: { ...model.view, tab: id } }
    const keys = [...headRows(shown, 80), ...bodyRows(shown, 80)].flat().flatMap(one => (one.key === undefined ? [] : [one.key]))
    expect(new Set(keys).size).toBe(keys.length)
  }
})

test('above the prompt the pane is as many rows whatever goes on, none too wide', () => {
  const model = full()
  const quiet: Model = { ...model, agents: [], workflows: [], skills: [], files: [], repos: [], plan: { goal: null, steps: [] }, session: EMPTY_SESSION }
  for (const columns of [28, 40, 58, 72, 78, 107]) {
    for (const one of [model, { ...model, agents: [] }, { ...model, agents: [], workflows: [] }, { ...model, agents: [], workflows: [], skills: [] }, quiet]) {
      const rows = miniRows(one, columns)
      expect(rows.length).toBe(MINI_ROWS)
      for (const row of rows) expect(rowWidth(row) <= columns).toBe(true)
    }
  }
})

import { expect, test } from 'claude-code/testing'

import { EMPTY_BACKLOG } from '../hooks/backlog'
import { EMPTY_SESSION, EMPTY_VIEW } from '../hooks/observe'
import { bandLine, bodyRows, expandedRows, headRows, MINI_ROWS, miniRows, rowWidth, TABS } from '../hooks/view'
import type { Model } from '../hooks/view'
import { full } from './model'

test('no row of any tab is wider than the pane, and no row breaks a line', () => {
  for (const columns of [28, 36, 50, 71, 72, 100, 160]) {
    for (const { id } of TABS) {
      for (const diagram of ['timeline', 'flow', 'sequence'] as const) {
        for (const history of ['chat', 'runs', 'resume'] as const) {
          const model = full()
          const workspace = history === 'resume' ? ('mrs' as const) : ({ timeline: 'repos', flow: 'changes', sequence: 'branches' } as const)[diagram]
          const lists = ({ chat: { skills: 'skills', open: '' }, runs: { skills: 'mcp', open: 'mcp:claude.ai Gmail' }, resume: { skills: 'mcp', open: 'mcp:claude.ai Slack' } } as const)[history]
          const shown = { ...model, view: { ...model.view, tab: id, diagram, history, workspace, ...lists, file: 'new.ts', isSplit: history === 'chat' } }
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
  const empty: Model = { ...model, session: EMPTY_SESSION, usage: null, skills: [], workflows: [], agents: [], servers: [], mcpTools: null, mcpUses: {}, rules: [], hooks: [], repos: [], files: [], chat: [], plan: { goal: null, steps: [] }, backlog: EMPTY_BACKLOG, changes: { root: '', files: [], note: '', diffs: 0 }, branches: { root: '', list: [], busy: '', error: '' }, mrs: { root: '', place: null, isKnown: false, list: [], at: 0, isLoading: false, error: '' }, atlas: { root: '', files: 0 }, runs: [], others: [] }
  for (const { id } of TABS) expect(bodyRows({ ...empty, view: { ...EMPTY_VIEW, tab: id } }, 50).length).toBeGreaterThan(1)
  expect(bodyRows({ ...empty, view: { ...EMPTY_VIEW, tab: 'skills', skills: 'mcp' } }, 50).length).toBeGreaterThan(1)
  expect(bandLine(empty, 80)).toBe(null)
})

test('two buttons never share a key', () => {
  for (const { id } of TABS) {
    for (const workspace of ['repos', 'changes', 'branches', 'mrs'] as const) {
      const model = full()
      const lists = workspace === 'mrs' ? ({ skills: 'mcp', open: 'mcp:claude.ai Slack' } as const) : {}
      const shown = { ...model, view: { ...model.view, tab: id, workspace, ...lists, file: 'new.ts' } }
      const keys = [...headRows(shown, 80), ...bodyRows(shown, 80)].flat().flatMap(one => (one.key === undefined ? [] : [one.key]))
      expect(new Set(keys).size).toBe(keys.length)
    }
  }
})

test('above the prompt the pane is as many rows whatever goes on, none too wide', () => {
  const model = full()
  const quiet: Model = { ...model, agents: [], workflows: [], skills: [], files: [], repos: [], plan: { goal: null, steps: [] }, session: EMPTY_SESSION, usage: null }
  for (const columns of [28, 40, 58, 72, 78, 107]) {
    for (const one of [model, { ...model, agents: [] }, { ...model, agents: [], workflows: [] }, { ...model, agents: [], workflows: [], skills: [] }, quiet]) {
      const rows = miniRows(one, columns)
      expect(rows.length).toBe(MINI_ROWS)
      for (const row of rows) expect(rowWidth(row) <= columns).toBe(true)
    }
  }
})

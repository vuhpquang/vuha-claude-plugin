import { expect, mock, test } from 'claude-code/testing'

import { segsWidth, tokens } from '../hooks/format'
import { cellsOf, effortIn, effortSet, toneOf, usageOf } from '../hooks/usage'
import { bodyRows, headRows, miniRows, rowWidth } from '../hooks/view'
import type { Row } from '../hooks/rows'
import type { ContextRow } from '../types'
import { full } from './model'

const row = (name: string, count: number, kind: ContextRow['kind'] = 'used'): ContextRow => ({ name, tokens: count, color: 'claude', kind })
const words = (rows: readonly Row[]) => rows.map(one => one.flatMap(item => item.segs.map(part => part.text)).join('')).join('\n')
const sum = (cells: readonly { count: number }[]) => cells.reduce((total, one) => total + one.count, 0)

test('token counts are short, whatever their size', () => {
  expect([0, 512, 4200, 17000, 978_800, 1_000_000, 1_250_000].map(tokens)).toEqual(['', '512', '4.2k', '17k', '979k', '1M', '1.3M'])
})

test('the context bar fills its width exactly, and a tiny category keeps a cell', () => {
  const rows = [row('Skills', 10), row('Tools', 17000), row('Messages', 0), row('Free space', 982_990, 'free')]
  const cells = cellsOf(rows, 1_000_000, 50)
  expect(sum(cells)).toBe(50)
  expect(cells.map(one => one.row.name)).toEqual(['Skills', 'Tools', 'Free space'])
  expect(cells[0]?.count).toBe(1)
  // Full, or past the window, there is no free space left to give way.
  expect(sum(cellsOf([row('a', 700), row('b', 900), row('c', 1)], 1000, 28))).toBe(28)
  expect(cellsOf([], 1000, 28)).toEqual([])
})

test('a level is green, yellow from 50, red from 80', () => {
  expect([9, 50, 80, 120].map(toneOf)).toEqual(['ok', 'warn', 'bad', 'bad'])
})

test('the effort in the settings is the one of the model, else the one for all', () => {
  const settings = { effortLevel: 'high', modelSettings: { 'claude-opus-5-6': { effortLevel: 'xhigh' } } }
  expect(effortIn(settings, 'claude-opus-5-6[1m]')).toBe('xhigh')
  expect(effortIn(settings, 'claude-haiku-5-5')).toBe('high')
  expect(effortIn({ effortLevel: 'loud' }, 'x')).toBe(null)
  expect(effortIn(null, 'x')).toBe(null)
  expect(effortSet('Set effort level to xhigh (this session only): Deeper reasoning than high, just below maximum')).toBe('xhigh')
  expect(effortSet('Kept effort level as high')).toBe(null)
})

test('usage without a breakdown still says the model and the fill', () => {
  const usage = usageOf({ startedAt: 5, context: { window: 200_000, tokens: 50_000, percent: 25 }, rateLimits: [] }, 'opus')
  expect(usage).toMatchObject({ model: 'opus', totalTokens: 50_000, maxTokens: 200_000, percentage: 25, compactsAt: null, rows: [], costUsd: null })
})

test('model, effort and context fill are in the head of every tab and in the small form', () => {
  const model = full()
  expect(words(headRows(model, 85))).toMatch(/Opus 5\.6 · xhigh effort .*23%/)
  expect(words(headRows(model, 28))).toMatch(/Opus 5\.6 · xhigh .*23%/)
  expect(words(miniRows(model, 85))).toMatch(/Opus 5\.6 · xhigh effort .*23%/)
  // A model that takes no effort is shown without one; before anything is known there is no line.
  expect(words(headRows({ ...model, session: { ...model.session, effort: '' } }, 85))).toMatch(/Opus 5\.6 {2}/)
  expect(words(headRows({ ...model, usage: null }, 85))).not.toMatch(/ctx/)
})

test('Overview breaks the context window down', () => {
  const model = full()
  const shown = words(bodyRows(model, 85))
  for (const one of [/Context ─.* 234k \/ 1M/, /■ system prompt +4\.2k +0%/, /■ free space +733k +73%/, /≈\$1\.23/, /5h 10%/, /7d 82%/, /compact ở 967k/]) expect(shown).toMatch(one)
  // An empty category is no news.
  expect(shown).not.toMatch(/custom agents/)
  for (const columns of [28, 50, 72, 160]) for (const one of bodyRows(model, columns)) expect(rowWidth(one) <= columns).toBe(true)
  expect(segsWidth([])).toBe(0)
})

const PANE = {
  plugin: 'mission-control', component: 'Pane', requestId: 'mission-control', surface: 'terminal',
  props: { title: 'Mission Control', isFocused: true, bodyColumns: 85, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('the pane follows the model, and the effort each request carries', async ($, on) => {
  const clock = mock.clock(on)
  let name = 'Opus 5.6'
  mock.store(on)
  mock.env(on, { HOME: '/u' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/w' }))
  on('session.model', () => ({ value: name }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000, tokens: 50_000, percent: 25 }, rateLimits: [] } }))
  on('settings.read', () => ({ value: { effortLevel: 'high', modelSettings: { 'Haiku 5.5': { effortLevel: 'medium' } } } }) as never)
  on('command.register', () => ({ value: { command: 'mc' } }))
  let said = 'Set effort level to low (this session only): Quick'
  on('command.run', () => ({}))
  on('session.messages', () => ({ value: [{ role: 'user', text: `<local-command-stdout>${said}</local-command-stdout>` }] }) as never)
  on('tool.register', () => ({ value: { tool: 'mcp__mission-control__step' } }))
  on('ui.panes', () => ({ value: [] }))
  on('ui.open', () => ({ value: { isPlaced: true as const } }))
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
  })
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount(PANE)
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
  await clock.advance(1100)
  expect(await has(/Opus 5\.6/)).toBe(true)
  expect(await has(/^high$/)).toBe(true)

  name = 'Haiku 5.5'
  await clock.advance(1100)
  expect(await has(/Haiku 5\.5/)).toBe(true)
  expect(await has(/^medium$/)).toBe(true)

  await $.command.run({ command: 'effort', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 90 } })
  await clock.advance(600)
  expect(await has(/^low$/)).toBe(true)
  said = 'Cancelled'
  await $.command.run({ command: 'effort', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 90 } })
  await clock.advance(600)
  expect(await has(/^low$/)).toBe(true)

  const step = async (more: object) => {
    const stream = $.turn.step({ turnId: 't', index: 0, model: 'm', messageCount: 1, ...more } as never)
    for await (const _ of stream) void _
    await stream.result
  }
  await step({ effort: 'max' })
  expect(await has(/^max$/)).toBe(true)
  // An agent's own effort is not the session's.
  await step({ effort: 'low', agentId: 'a1' })
  expect(await has(/^max$/)).toBe(true)
  await ui.unmount()
})

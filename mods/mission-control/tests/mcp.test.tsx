import { expect, mock, test } from 'claude-code/testing'

import { serverEntries, toolsOf } from '../hooks/mcp'
import { bodyRows } from '../hooks/view'
import type { Row } from '../hooks/rows'
import type { McpServer } from '../types'
import { full } from './model'

const words = (rows: readonly Row[]) => rows.map(one => one.flatMap(item => item.segs.map(part => part.text)).join('')).join('\n')
const server = (name: string, state: McpServer['state'] = 'connected'): McpServer => ({ name, scope: 'user', state })
const tool = (name: string) => ({ name, description: '' })

test('each tool stands under its server, however the name was spelled for the model', () => {
  const entries = serverEntries(
    [server('claude.ai monday.com', 'needs-auth'), server('claude.ai Gmail'), server('plugin:kit:docs'), server('a'), server('a__b'), server('down', 'failed')],
    ['claude_ai_Gmail__reply', 'plugin_kit_docs__query', 'a__x', 'a__b__y', 'claude_ai_monday_com__authenticate', 'hosted__go'].map(one => tool(`mcp__${one}`)),
    { mcp__a__b__y: 2 },
  )

  // What failed first, what waits for a sign-in last; a server the engine did not list keeps its tools.
  expect(entries.map(one => [one.name, one.tools.map(each => each.name).join()])).toEqual([
    ['down', ''], ['a', 'x'], ['a__b', 'y'], ['claude.ai Gmail', 'reply'], ['hosted', 'go'], ['plugin:kit:docs', 'query'], ['claude.ai monday.com', 'authenticate'],
  ])
  expect(entries.filter(one => one.uses > 0).map(one => [one.name, one.uses])).toEqual([['a__b', 2]])
})

test('only MCP tools are listed, their words on one line', () => {
  expect(toolsOf([{ name: 'Bash', description: 'x', mcp: false }, { name: 'mcp__a__b', description: 'Một\n  hai', mcp: true }])).toEqual([{ name: 'mcp__a__b', description: 'Một hai' }])
})

test('the list says what works and what needs the person', () => {
  const model = full()
  const draw = (open = '') => words(bodyRows({ ...model, view: { ...model.view, tab: 'skills', skills: 'mcp', open } }, 100))
  expect(draw()).toMatch(/MCP · 1 lỗi/)
  expect(draw()).toMatch(/1 lỗi · 2 kết nối · 1 cần đăng nhập/)
  expect(draw()).toMatch(/▸ claude\.ai Gmail +3 lần · 2 tool/)
  expect(draw('mcp:claude.ai Gmail')).toMatch(/ {4}reply .* 3 lần/)
  expect(draw('mcp:claude.ai Slack')).toMatch(/cần đăng nhập · nguồn: claude\.ai +▐\/mcp▌/)
})

const PANE = {
  plugin: 'mission-control', component: 'Pane', requestId: 'mission-control', surface: 'terminal',
  props: { title: 'Mission Control', isFocused: true, bodyColumns: 200, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('the tools are listed only once the MCP list is opened; calls are counted; a large server is paged', async ($, on) => {
  let listed = 0
  let servers = [server('big'), server('other')]
  const clock = mock.clock(on)
  mock.store(on)
  mock.env(on, { HOME: '/u' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/w' }))
  on('command.register', () => ({ value: { command: 'mc' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__mission-control__step' } }))
  on('ui.panes', () => ({ value: [] }))
  on('ui.open', () => ({ value: { isPlaced: true as const } }))
  on('tool.call', () => ({ result: 'ok' }))
  on('state.get', { plugin: 'engine', key: 'servers' }, () => ({ value: { value: servers, version: 1 } }) as never)
  on('tool.list', () => {
    listed += 1

    return { value: Array.from({ length: 200 }, (_, at) => ({ name: `mcp__big__tool_number_${at}`, description: 'Does one thing with what it is given. '.repeat(9), mcp: true })) }
  })
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await clock.advance(3000)
  await $.tool.call({ tool: 'mcp__big__tool_number_7' } as never)
  await $.tool.call({ tool: 'mcp__big__tool_number_7' } as never)

  const ui = await $.ui.mount(PANE)
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
  await ui.press({ key: 'tab-skills' })
  expect(listed).toBe(0)
  await ui.press({ key: 'switch-mcp' })
  expect(listed).toBe(1)
  expect(await has(/2 lần/)).toBe(true)
  expect(await has(/200 tool/)).toBe(true)
  await ui.press({ key: 'open-mcp:big' })
  expect(await has(/tool_number_0 /)).toBe(true)
  expect(await has(/dòng chưa hiện/)).toBe(false)
  await ui.press({ key: 'page-1' })
  await ui.press({ key: 'page-2' })
  expect(await has(/tool_number_199/)).toBe(true)
  await ui.press({ key: 'open-mcp:big#2' })
  expect(await has(/tool_number/)).toBe(false)
  // Nothing changed, so a list on show is not read again and again.
  await clock.advance(5000)
  expect(listed).toBe(1)
  servers = []
  await ui.press({ key: 'switch-skills' })
  await ui.press({ key: 'switch-mcp' })
  // Its tools are still there, so the server is.
  expect(await has(/200 tool/)).toBe(true)
  await ui.unmount()
})

test('/mc mcp opens the pane at the list', async ($, on) => {
  mock.store(on)
  mock.clock(on)
  on('ui.panes', () => ({ value: [] }))
  on('ui.open', () => ({ value: { isPlaced: true as const } }))
  on('tool.list', () => ({ value: [] }))
  await $.command.run({ command: 'mc', args: 'mcp', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 200 } })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /không có MCP server nào/ })).toBeDefined()
  await ui.unmount()
})

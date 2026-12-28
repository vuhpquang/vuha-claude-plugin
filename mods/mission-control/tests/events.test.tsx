import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'mission-control',
  component: 'Pane',
  requestId: 'mission-control',
  surface: 'terminal',
  props: { title: 'Mission Control', isFocused: true, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('events pass through untouched and the pane shows what they said', async ($, on) => {
  mock.store(on)
  mock.clock(on)
  on('session.id', () => ({ value: 's1' }))
  on('ui.panes', () => ({ value: [] }))
  on('tool.call', () => ({ result: { stdout: 'kept' } }))
  mock.env(on, { HOME: '/u' })
  on('fs.exists', (_, e) => ({ value: e.path === '/u/.claude/skills/fix/SKILL.md' }))
  on('fs.read', () => ({ value: '1. Đọc code\n2. Viết test' }))
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'a1' }))
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))

  expect(await $.turn.start({ text: 'sửa lỗi này', turnId: 't1' })).toEqual({ turnId: 't1' })
  await $.tool.call({ tool: 'Skill', skill: 'fix' })
  expect(await $.agent.spawn({
    tool_use_id: 'u1', prompt: 'p', description: 'tìm chỗ lỗi', subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm', background: true, fork: false,
  })).toMatchObject({ agentId: 'a1' })
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' })).result).toEqual({ stdout: 'kept' })

  // A session hands the arguments beside the call's keys.
  expect((await $.tool.call({ tool: 'mcp__mission-control__step', step: 1 })).result).toBe('fix: 0/2 done.')
  const step = await $.tool.call({ tool: 'mcp__mission-control__step', input: { step: 2 } })
  expect(step.text).toBe('fix: 1/2 done.')
  expect((await $.tool.call({ tool: 'mcp__mission-control__step', input: { step: 'x' } })).deny).toContain('whole number')

  const steps = [{ title: 'Đọc', status: 'done' }, { title: 'Sửa', status: 'in_progress' }]
  expect((await $.tool.call({ tool: 'mcp__mission-control__plan', goal: 'Sửa lỗi', steps })).result).toBe('Plan updated: 1/2 done, now: Sửa.')
  expect((await $.tool.call({ tool: 'mcp__mission-control__plan', steps: [{ title: 'x', status: 'later' }] })).deny).toContain('use pending, in_progress or done')

  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'tab-plan' })
  expect(await ui.find({ type: 'Text', text: /Plan: Sửa lỗi/ })).toBeDefined()
  await ui.press({ key: 'tab-overview' })
  expect(await ui.find({ type: 'Text', text: /step 2\/2/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /tìm chỗ lỗi/ })).toBeDefined()
  // An agent shows the model it was given, then what each request really runs on.
  await ui.press({ key: 'tab-agents' })
  expect(await ui.find({ type: 'Text', text: /Haiku 5\.5 · skill: fix/ })).toBeDefined()
  const stream = $.turn.step({ turnId: 't2', index: 0, model: 'claude-sonnet-5-6', messageCount: 1, effort: 'low', agentId: 'a1' } as never)
  for await (const _ of stream) void _
  await stream.result
  expect(await ui.find({ type: 'Text', text: /Sonnet 5\.6 low · skill: fix/ })).toBeDefined()
  await ui.press({ key: 'tab-skills' })
  expect(await ui.find({ type: 'Text', text: /Viết test/ })).toBeDefined()
  await ui.press({ key: 'tab-history' })
  expect(await ui.find({ type: 'Text', text: /sửa lỗi này/ })).toBeDefined()
  await ui.unmount()
})

test('a broken state store does not break a call', async ($, on) => {
  on('state.get', () => {
    throw new Error('no state')
  })
  on('tool.call', () => ({ result: { stdout: 'kept' } }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  expect(await $.turn.start({ text: 'x', turnId: 't1' })).toEqual({ turnId: 't1' })
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' })).result).toEqual({ stdout: 'kept' })
})

test('the pane opens once as a session starts, and not again on a reload', async ($, on) => {
  let opened = 0
  mock.store(on)
  mock.clock(on)
  mock.env(on, { HOME: '/u' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/w' }))
  on('command.register', () => ({ value: { command: 'mc' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__mission-control__step' } }))
  on('ui.open', () => {
    opened += 1

    return { value: { isPlaced: true as const } }
  })
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  expect(opened).toBe(1)
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  expect(opened).toBe(1)
})

test('/mc shows a pane that waits undrawn on a narrow terminal, and closes a shown one', async ($, on) => {
  const did: string[] = []
  let isPlaced = false
  mock.store(on)
  mock.clock(on)
  on('ui.panes', () => ({ value: [{ id: 'mission-control', title: 'Mission Control', isShown: isPlaced, isPlaced, isFocused: false }] }))
  on('ui.open', () => {
    did.push('open')

    return { value: { isPlaced: true as const } }
  })
  on('ui.close', () => {
    did.push('close')

    return { value: undefined }
  })
  await $.command.run({ command: 'mc', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 90 } })
  isPlaced = true
  await $.command.run({ command: 'mc', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 90 } })
  expect(did).toEqual(['open', 'close'])
})

test('a session put in place by /clear is read again', async ($, on) => {
  let id = 's1'
  const clock = mock.clock(on)
  mock.store(on)
  mock.env(on, { HOME: '/u' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: id }))
  on('session.cwd', () => ({ value: `/w/${id}` }))
  on('command.register', () => ({ value: { command: 'mc' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__mission-control__step' } }))
  on('ui.panes', () => ({ value: [] }))
  on('ui.open', () => ({ value: { isPlaced: true as const } }))
  await $.session.start({ cwd: '/w/s1', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /w\/s1/ })).toBeDefined()
  id = 's2'
  await clock.advance(1100)
  expect(await ui.find({ type: 'Text', text: /w\/s2/ })).toBeDefined()
})

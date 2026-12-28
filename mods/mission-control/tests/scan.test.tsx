import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'mission-control', component: 'Pane', requestId: 'mission-control', surface: 'terminal',
  props: { title: 'Mission Control', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

const entry = (name: string, kind: 'dir' | 'file' | 'other') => ({ name, kind, size: 0, mtimeMs: 0, isLink: kind === 'other' })
const text = (what: string) => `---\nname: ${what}\ndescription: Mô tả ${what}\n---\n`

test('the tabs list what is on disk, linked skills too, and fold open; a link out of the project is left out', async ($, on) => {
  const folders: Record<string, ReturnType<typeof entry>[]> = {
    '/u/.claude/skills': [entry('mine', 'dir'), entry('linked', 'other')],
    '/repo/.claude/skills': [entry('leak', 'other')],
    '/p/kit/agents': [entry('scout.md', 'file')],
    '/p/off/agents': [entry('hidden.md', 'file')],
  }
  const files: Record<string, string> = {
    '/u/.claude/plugins/installed_plugins.json': JSON.stringify({ plugins: { 'kit@m': [{ installPath: '/p/kit' }], 'off@m': [{ installPath: '/p/off' }] } }),
    '/u/.claude/skills/mine/SKILL.md': text('mine'),
    '/u/.claude/skills/linked/SKILL.md': text('linked'),
    '/repo/.claude/skills/leak/SKILL.md': text('leak'),
    '/p/kit/agents/scout.md': text('scout'),
    '/p/off/agents/hidden.md': text('hidden'),
    '/repo/CLAUDE.md': 'Luôn viết test trước',
  }
  mock.store(on)
  mock.clock(on)
  mock.env(on, { HOME: '/u' })
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.panes', () => ({ value: [] }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: e.name } }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '' } }) as never)
  on('settings.read', () => ({ value: { enabledPlugins: { 'kit@m': true } } }))
  on('fs.list', (_, e) => ({ value: folders[e.path ?? ''] ?? [] }))
  on('fs.exists', (_, e) => ({ value: e.path in files }))
  on('fs.stat', (_, e) => {
    const isFile = e.path in files
    if (!isFile && e.path !== '/repo') throw new Error('ENOENT')

    return { value: { kind: isFile ? 'file' : 'dir', size: 10, mtimeMs: 0, isLink: false, version: '1', realPath: e.path.includes('leak') ? '/etc/secret' : e.path } } as never
  })
  on('fs.read', (_, e) => {
    const found = files[e.path]
    if (found === undefined) throw new Error('ENOENT')

    return { value: found }
  })
  await $.session.start({ source: 'startup', cwd: '/repo' } as never)

  const ui = await $.ui.mount(PANE)
  const has = async (words: RegExp) => (await ui.find({ type: 'Text', text: words })) !== undefined
  await ui.press({ key: 'tab-skills' })
  expect(await has(/2 có sẵn/)).toBe(true)
  await ui.press({ key: 'open-skill-set:#0' })
  expect(await has(/leak/)).toBe(false)
  await ui.press({ key: 'open-skill:linked' })
  expect(await has(/Mô tả linked/)).toBe(true)
  await ui.press({ key: 'open-skill:linked' })
  expect(await has(/Mô tả linked/)).toBe(false)
  await ui.press({ key: 'tab-agents' })
  expect(await has(/off/)).toBe(false)
  await ui.press({ key: 'open-agent-set:kit#0' })
  await ui.press({ key: 'open-agent:kit:scout' })
  expect(await has(/Mô tả scout/)).toBe(true)
  await ui.press({ key: 'tab-rules' })
  await ui.press({ key: 'open-rule:CLAUDE.md' })
  expect(await has(/Luôn viết test trước/)).toBe(true)
  await ui.unmount()
})

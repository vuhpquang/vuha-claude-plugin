import { expect, mock, test } from 'claude-code/testing'

import { bandLine, bodyRows, headRows, miniRows } from '../hooks/view'
import type { Row } from '../hooks/rows'
import { full } from './model'

const words = (rows: readonly Row[]) => rows.map(one => one.flatMap(item => item.segs.map(part => part.text)).join('')).join('\n')
const keys = (rows: readonly Row[]) => rows.flat().flatMap(one => (one.key === undefined ? [] : [one.key]))

test('the head of the pane and the small form lead to the branches and the changes', () => {
  const model = full()
  for (const rows of [headRows(model, 85), headRows(model, 28), miniRows(model, 85)]) {
    expect(keys(rows)).toContain('head-branch')
    expect(keys(rows)).toContain('head-diff')
  }
  // Pressed again, the branch goes back to where it was opened from.
  const open = { ...model, view: { ...model.view, tab: 'workspace' as const, workspace: 'branches' as const, back: { tab: 'agents' as const, isExpanded: false } } }
  const item = headRows(open, 85).flat().find(one => one.key === 'head-branch')
  expect(item?.action).toMatchObject({ kind: 'view', patch: { tab: 'agents', workspace: 'repos', back: null } })
})

test('with the pane closed the band always has the model and the context', () => {
  const model = full()
  const band = (one: typeof model, columns = 120) => words([[{ segs: bandLine(one, columns) ?? [] }]])
  const quiet = { ...model, agents: [], workflows: [], skills: [], plan: { goal: null, steps: [] }, session: { ...model.session, isWorking: false } }
  expect(band(quiet)).toMatch(/^Opus 5\.6 · xhigh .*7d 82% reset \d\d\/\d\d \d\d:\d\d {2}ctx 23%$/)
  expect(band(quiet, 40)).toMatch(/^Opus 5\.6 · xhigh .*ctx 23%$/)
  expect(band(model, 40)).toMatch(/^◐ Hai/)
})

test('a context past its limit is an alert with /compact, and only then', () => {
  const model = full()
  expect(words(bodyRows(model, 85))).toMatch(/! Context +Đã dùng 23%, tự compact ở 967k +▐\/compact▌/)
  expect(words(bodyRows({ ...model, contextPercent: 80 }, 85))).not.toMatch(/\/compact/)
  expect(words(bodyRows({ ...model, contextPercent: 0 }, 85))).not.toMatch(/\/compact/)
})

test('a running agent says its model and effort', () => {
  const model = full()
  expect(words(bodyRows({ ...model, view: { ...model.view, tab: 'agents' } }, 85))).toMatch(/ {2}Opus 5\.6 xhigh · skill: x/)
})

const PANE = {
  plugin: 'mission-control', component: 'Pane', requestId: 'mission-control', surface: 'terminal',
  props: { title: 'Mission Control', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

const ran = (stdout = '', exitCode = 0, stderr = '') => ({ value: { exitCode, stdout, stderr, isStdoutTruncated: false, isStderrTruncated: false } })

test('press the branch, narrow, pick; open a changed file; run an agent', async ($, on) => {
  const asked: string[] = []
  const sent: string[] = []
  const toasts: string[] = []
  let branch = 'main'
  let isFiltered = false
  const clock = mock.clock(on)
  mock.store(on)
  mock.env(on, { HOME: '/u' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('session.model', () => ({ value: 'Opus 5.6' }))
  on('settings.read', () => ({ value: { enabledPlugins: { 'kit@m': true } } }) as never)
  on('command.register', () => ({ value: { command: 'mc' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__mission-control__step' } }))
  on('ui.panes', () => ({ value: [] }))
  on('ui.open', () => ({ value: { isPlaced: true as const } }))
  on('ui.toast', (_, e) => {
    toasts.push(String(e.text))

    return { value: undefined }
  })
  on('prompt.submit', (_, e) => {
    sent.push(e.text)

    return { text: e.text } as never
  })
  on('fs.exists', () => ({ value: false }))
  on('fs.list', (_, e) => ({ value: e.path === '/p/kit/agents' ? [{ name: 'scout.md', kind: 'file' as const, size: 9, mtimeMs: 0, isLink: false }] : [] }))
  on('fs.stat', (_, e) => ({ value: { kind: e.path === '/repo' ? 'dir' : 'file', size: 9, mtimeMs: 0, isLink: false, version: '1', realPath: e.path } }) as never)
  on('fs.read', (_, e) => {
    if (e.path === '/u/.claude/plugins/installed_plugins.json') return { value: JSON.stringify({ plugins: { 'kit@m': [{ installPath: '/p/kit' }] } }) }
    if (e.path === '/p/kit/agents/scout.md') return { value: '---\nname: scout\nmodel: haiku\ndescription: Tìm\n---\n' }
    if (e.path === '/repo/new.ts') return { value: 'a\nb\n' }
    throw new Error('ENOENT')
  })
  on('process.run', (_, e) => {
    const line = e.argv.join(' ')
    asked.push(line)
    if (line.includes('--show-toplevel')) return ran('/repo\n/repo/.git\n')
    if (line.includes('config --list')) return ran(isFiltered ? 'local\0filter.x.clean\0' : '')
    if (line.includes('--porcelain=v2')) return ran(`# branch.head ${branch}\n# branch.ab +0 -2\n1 .M N... 1 1 1 a b src/a.ts\n`)
    if (line.includes('--porcelain=v1')) return ran(' M src/a.ts\0?? new.ts\0')
    if (line.includes('--numstat')) return ran('1\t1\tsrc/a.ts\0')
    if (line.includes('for-each-ref') && line.endsWith('refs/heads')) return ran('refs/heads/main\t100\nrefs/heads/feat/pay\t90\n')
    if (line.includes('for-each-ref')) return ran('refs/remotes/origin/feat/new\t80\n')
    if (line.endsWith('HEAD -- src/a.ts')) return ran('@@ -1 +1 @@\n-cũ đây\n+mới đây\n')
    if (line.endsWith('switch --track origin/feat/new')) return ran('', 1, 'error: you need to resolve your current index first\n')
    if (line.endsWith('switch feat/pay')) branch = 'feat/pay'

    return ran()
  })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await clock.advance(4000)
  const ui = await $.ui.mount(PANE)
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined

  await ui.press({ key: 'tab-agents' })
  await ui.press({ key: 'open-agent-set:kit#0' })
  await ui.press({ key: 'open-agent:kit:scout' })
  await ui.press({ key: 'run-agent:kit:scout' })
  expect(sent).toEqual(['Use the kit:scout subagent for the current task.'])

  await ui.press({ key: 'head-branch' })
  expect(await has(/feat\/pay/)).toBe(true)
  expect(await has(/Pull 2/)).toBe(true)
  const filter = String((await ui.find({ type: 'Input' }))?.key)
  await ui.input({ key: filter, text: 'new', kind: 'change' })
  expect(await has(/feat\/pay/)).toBe(false)
  await ui.press({ key: 'branch-origin/feat/new' })
  expect(await has(/resolve your current index/)).toBe(true)
  await ui.input({ key: filter, text: 'pay', kind: 'submit' })
  expect(asked.at(-1)).not.toContain('switch -c')
  expect(asked.some(one => one === 'git -C /repo switch feat/pay')).toBe(true)
  expect(toasts).toContain('Đã chuyển sang feat/pay')
  // Back to the tab the list was opened from, with the new branch in the head.
  expect(await ui.find({ key: 'open-agent-set:kit#0' })).toBeDefined()
  expect(await has(/⑂ feat\/pay/)).toBe(true)

  // Another visit starts with an empty field, for the whole list.
  await ui.press({ key: 'head-branch' })
  expect(await has(/3 nhánh/)).toBe(true)
  expect((await ui.find({ type: 'Input' }))?.key).not.toBe(filter)
  await ui.press({ key: 'head-diff' })
  expect(await has(/2 file · \+3 -1/)).toBe(true)
  await ui.press({ key: 'change-src/a.ts' })
  expect(asked.at(-1)).toContain('--ignore-submodules=all')
  expect((await ui.find({ type: 'Code' }))?.props).toMatchObject({ format: 'diff', path: 'src/a.ts', source: '@@ -1,1 +1,1 @@\n-cũ đây\n+mới đây' })
  await ui.press({ key: 'diff-mode' })
  expect(await ui.find({ type: 'Code' })).toBeUndefined()
  expect(await has(/mới/)).toBe(true)
  await ui.press({ key: 'review-changes' })
  expect(sent.at(-1)).toContain('the uncommitted changes in the file "src/a.ts"')
  await ui.press({ key: 'commit-push' })
  expect(sent.at(-1)).toContain('Commit')
  // The repository names a filter after the list was read: no diff is asked for.
  isFiltered = true
  const before = asked.length
  await ui.press({ key: 'change-new.ts' })
  expect(asked.slice(before).some(one => one.includes(' diff '))).toBe(false)
  expect(await has(/tự khai báo filter/)).toBe(true)
  await ui.unmount()
})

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
    if (line.includes('--porcelain=v2')) return ran(`# branch.head ${branch}\n# branch.upstream origin/${branch}\n# branch.ab +0 -2\n1 .M N... 1 1 1 a b src/a.ts\n`)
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

const BAND = { plugin: 'mission-control', component: 'AbovePrompt', requestId: 'above', surface: 'terminal', props: { bodyColumns: 120, hasSurvey: false } } as const

test('pane closed: the band has the branch and a pull, and choosing a branch closes the pane again', async ($, on) => {
  const toasts: string[] = []
  const ran_: string[] = []
  let isOpen = false
  let branch = 'main'
  const clock = mock.clock(on)
  mock.store(on)
  mock.env(on, { HOME: '/u' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('session.model', () => ({ value: 'Opus 5.6' }))
  on('settings.read', () => ({ value: {} }) as never)
  on('command.register', () => ({ value: { command: 'mc' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__mission-control__step' } }))
  on('ui.panes', () => ({ value: isOpen ? [{ id: 'mission-control', isPlaced: true }] : [] }) as never)
  on('ui.open', () => {
    isOpen = true

    return { value: { isPlaced: true as const } }
  })
  on('ui.close', () => {
    isOpen = false

    return { value: undefined } as never
  })
  on('ui.toast', (_, e) => {
    toasts.push(String(e.text))

    return { value: undefined }
  })
  on('fs.exists', () => ({ value: false }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', (_, e) => {
    const line = e.argv.join(' ')
    ran_.push(line)
    if (line.includes('--show-toplevel')) return ran('/repo\n/repo/.git\n')
    if (line.includes('--porcelain=v2')) return ran(`# branch.head ${branch}\n# branch.upstream origin/${branch}\n# branch.ab +1 -2\n1 .M N... 1 1 1 a b src/a.ts\n`)
    if (line.endsWith('refs/heads')) return ran('refs/heads/main\t100\nrefs/heads/feat/pay\t90\n')
    if (line.endsWith('pull --ff-only')) return ran('', 1, 'fatal: Not possible to fast-forward, aborting.\n')
    if (line.endsWith('switch feat/pay')) branch = 'feat/pay'

    return ran()
  })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  isOpen = false
  await clock.advance(4000)
  const band = await $.ui.mount(BAND as never)
  expect((await band.find({ key: 'band-branch' }))?.text).toBe('⑂ main*')
  expect((await band.find({ key: 'band-pull' }))?.text).toBe('↻ ↓2 ↑1')
  await band.press({ key: 'band-pull' })
  expect(toasts).toContain('pull lỗi: fatal: Not possible to fast-forward, aborting.')
  await band.press({ key: 'band-branch' })
  expect(isOpen).toBe(true)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'branch-feat/pay' })
  expect(isOpen).toBe(false)
  expect(ran_).toContain('git -C /repo switch feat/pay')
  expect(toasts).toContain('Đã chuyển sang feat/pay')
  // The next time the pane opens it is where it was.
  expect(await ui.find({ type: 'Input' })).toBeUndefined()
  expect((await $.command.run({ command: 'pull', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 90 } }) as { text?: string }).text).toContain('Pull lỗi: fatal')
  await ui.unmount()
  await band.unmount()
})

test('merge requests are read with the token, linked, and sent to review', async ($, on) => {
  const asked: { url: string; token: string; redirect: string }[] = []
  const sent: string[] = []
  let status = 200
  const clock = mock.clock(on)
  mock.store(on)
  mock.env(on, { HOME: '/u', GITLAB_API_URL: 'https://gitlab.example.com/api/v4/', GITLAB_TOKEN: 'secret' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/w' }))
  on('session.model', () => ({ value: 'Opus 5.6' }))
  on('settings.read', () => ({ value: {} }) as never)
  on('command.register', () => ({ value: { command: 'mc' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__mission-control__step' } }))
  on('ui.panes', () => ({ value: [{ id: 'mission-control', isPlaced: true }] }) as never)
  on('ui.open', () => ({ value: { isPlaced: true as const } }))
  on('fs.exists', () => ({ value: false }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ran('', 128))
  on('prompt.submit', (_, e) => {
    sent.push(e.text)

    return { text: e.text } as never
  })
  on('http.fetch', (_, e) => {
    asked.push({ url: e.url, token: String(e.init?.headers?.['PRIVATE-TOKEN']), redirect: String(e.init?.redirect) })
    const mr = (iid: number, title: string, path = `g/app/-/merge_requests/${iid}`) => ({ id: iid, iid, title, web_url: `https://gitlab.example.com/${path}`, references: { full: `g/app!${iid}` }, author: { username: 'lan' }, detailed_merge_status: 'mergeable', user_notes_count: 2 })
    const body = e.url.endsWith('/user') ? { id: 7 } : e.url.includes('reviewer_id=7') ? [mr(42, 'feat: thêm nút')] : [mr(43, 'fix'), mr(44, 'lạ', 'a b')]

    return { value: { status, ok: status === 200, headers: {}, text: JSON.stringify(body) } } as never
  })
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await clock.advance(1100)
  const ui = await $.ui.mount(PANE)
  expect(asked).toEqual([])
  await ui.press({ key: 'tab-workspace' })
  await ui.press({ key: 'switch-mrs' })
  await clock.advance(1100)
  expect(asked.length).toBe(3)
  expect(asked[0]).toEqual({ url: 'https://gitlab.example.com/api/v4/user', token: 'secret', redirect: 'manual' })
  expect((await ui.findAll({ type: 'Link' })).map(one => one.props.href)).toEqual(['https://gitlab.example.com/g/app/-/merge_requests/42', 'https://gitlab.example.com/g/app/-/merge_requests/43'])
  expect(await ui.find({ type: 'Text', text: /ready · g\/app · @lan · 2 comment/ })).toBeDefined()
  await ui.press({ key: 'mr-review-42' })
  expect(sent).toEqual(['Review this GitLab merge request: https://gitlab.example.com/g/app/-/merge_requests/42'])
  // A failed read says so and keeps the list.
  status = 401
  await ui.press({ key: 'mrs-refresh' })
  expect(await ui.find({ type: 'Text', text: /GitLab trả về 401 cho \/user/ })).toBeDefined()
  expect((await ui.findAll({ type: 'Link' })).length).toBe(2)
  await ui.unmount()
})

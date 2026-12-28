import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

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

const QUIET_MS = 10 * 60 * 1000

type Site = { remote: string; env?: Record<string, string>; gh?: () => ReturnType<typeof ran> }

// A session in /repo with that remote; what it asked of the network is in `calls`.
const hosted = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], site: Site) => {
  const calls: { url: string; token: string; redirect: string }[] = []
  const commands: string[] = []
  const sent: string[] = []
  const status = { code: 200 }
  const clock = mock.clock(on)
  mock.store(on)
  mock.env(on, { HOME: '/u', ...site.env })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('session.model', () => ({ value: 'Opus 5.6' }))
  on('settings.read', () => ({ value: {} }) as never)
  on('command.register', () => ({ value: { command: 'mc' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__mission-control__step' } }))
  on('ui.panes', () => ({ value: [{ id: 'mission-control', isPlaced: true }] }) as never)
  on('ui.open', () => ({ value: { isPlaced: true as const } }))
  on('ui.toast', () => ({ value: undefined }))
  on('fs.exists', () => ({ value: false }))
  on('fs.list', () => ({ value: [] }))
  on('prompt.submit', (_, e) => {
    sent.push(e.text)

    return { text: e.text } as never
  })
  on('process.run', (_, e) => {
    const line = e.argv.join(' ')
    commands.push(line)
    if (line.includes('--show-toplevel')) return ran('/repo\n/repo/.git\n')
    if (line.includes('--porcelain=v2')) return ran('# branch.head feat/pay\n')
    if (line.endsWith(' remote')) return ran('origin\n')
    if (line.endsWith('remote get-url origin')) return ran(`${site.remote}\n`)
    if (e.argv[0] === 'ssh') return ran('user git\nhostname gitlab.example.com\nport 22\n')
    if (e.argv[0] === 'gh') return site.gh?.() ?? ran('', 1, 'no gh')

    return ran()
  })
  on('http.fetch', (_, e) => {
    calls.push({ url: e.url, token: String(e.init?.headers?.['PRIVATE-TOKEN']), redirect: String(e.init?.redirect) })
    const mr = (iid: number, title: string, more: object, path = `g/app/-/merge_requests/${iid}`) => ({ id: iid, iid, title, web_url: `https://gitlab.example.com/${path}`, author: { id: 1, username: 'lan' }, detailed_merge_status: 'mergeable', user_notes_count: 2, ...more })
    const list = [mr(42, 'feat: thêm nút', { reviewers: [{ id: 7 }] }), mr(43, 'pay', { source_branch: 'feat/pay', author: { id: 7, username: 'toi' } }), mr(44, 'lạ', {}, 'a b')]

    return { value: { status: status.code, ok: status.code === 200, headers: {}, text: JSON.stringify(e.url.endsWith('/user') ? { id: 7 } : list) } } as never
  })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await clock.advance(4000)
  const ui = await $.ui.mount(PANE)

  return { calls, commands, sent, status, clock, ui, words: async () => (await ui.findAll({ type: 'Text' })).map(one => one.text).join('\n') }
}

test('GitLab of one\'s own: found from the remote, asked only when allowed and pressed', async ($, on) => {
  const { calls, sent, status, clock, ui, words: shown } = await hosted($, on, { remote: 'git@work:g/app.git', env: { GITLAB_TOKEN: 'secret' } })
  await ui.press({ key: 'tab-workspace' })
  await ui.press({ key: 'switch-mrs' })
  expect(await shown()).toMatch(/gitlab\.example\.com · /)
  expect(await ui.find({ key: 'mrs-refresh' })).toBeUndefined()
  await ui.press({ key: 'trust-host' })
  // Neither the leave nor ten minutes with the list on screen asks the site anything.
  await clock.advance(QUIET_MS)
  expect(calls).toEqual([])
  expect(await shown()).toMatch(/không tự gọi gitlab\.example\.com/)

  await ui.press({ key: 'mrs-refresh' })
  expect(calls).toEqual([
    { url: 'https://gitlab.example.com/api/v4/user', token: 'secret', redirect: 'manual' },
    { url: 'https://gitlab.example.com/api/v4/projects/g%2Fapp/merge_requests?state=opened&order_by=updated_at&per_page=50', token: 'secret', redirect: 'manual' },
  ])
  expect(await shown()).toMatch(/Nhánh này[\s\S]*pay[\s\S]*Chờ bạn review[\s\S]*thêm nút[\s\S]*Đang mở khác[\s\S]*lạ/)
  expect((await ui.findAll({ type: 'Link' })).map(one => one.props.href)).toEqual(['https://gitlab.example.com/g/app/-/merge_requests/43', 'https://gitlab.example.com/g/app/-/merge_requests/42'])
  await ui.press({ key: 'request-42' })
  expect(sent).toEqual(['Review this GitLab merge request: https://gitlab.example.com/g/app/-/merge_requests/42'])

  // Pressed again at once it does not ask again; ten minutes later still not by itself.
  await ui.press({ key: 'mrs-refresh' })
  await clock.advance(QUIET_MS)
  expect(calls.length).toBe(2)
  // A failed read says so and keeps the list.
  status.code = 401
  await ui.press({ key: 'mrs-refresh' })
  expect(calls.length).toBe(4)
  expect(await shown()).toMatch(/GitLab trả về 401 cho \/user/)
  expect((await ui.findAll({ type: 'Link' })).length).toBe(2)
  await ui.unmount()
})

test('GitHub is asked through gh, which has its own token, and only when pressed', async ($, on) => {
  const node = { number: 12, title: 'Add a button', url: 'https://github.com/o/app/pull/12', isDraft: false, mergeable: 'MERGEABLE', reviewDecision: null, headRefName: 'x', author: { login: 'lan' }, comments: { totalCount: 1 }, reviewRequests: { nodes: [{ requestedReviewer: null }, { requestedReviewer: { login: 'me' } }] }, commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] } }
  const { calls, commands, clock, ui, words: shown } = await hosted($, on, {
    remote: 'https://user:pass@github.com/o/app.git',
    env: { GITLAB_TOKEN: 'secret' },
    gh: () => ran(JSON.stringify({ data: { viewer: { login: 'me' }, repository: { pullRequests: { nodes: [node] } } } })),
  })
  const asked = () => commands.filter(one => one.startsWith('gh ')).length
  await ui.press({ key: 'tab-workspace' })
  await ui.press({ key: 'switch-mrs' })
  await clock.advance(QUIET_MS)
  expect(asked()).toBe(0)
  await ui.press({ key: 'mrs-refresh' })
  expect(asked()).toBe(1)
  expect(calls).toEqual([])
  expect(await shown()).toMatch(/Chờ bạn review[\s\S]*#12[\s\S]*Add a button[\s\S]*ci failed/)
  expect(await shown()).not.toMatch(/pass/)
  await ui.unmount()
})

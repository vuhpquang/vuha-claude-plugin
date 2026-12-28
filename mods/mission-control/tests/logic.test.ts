import { expect, test } from 'claude-code/testing'

import { alertsOf, callEnded, errorKeyOf, mask, newAgent, openCalls } from '../hooks/agents'
import { clip, duration, line, segsWidth, width, wrap } from '../hooks/format'
import { commandName, configuredHooks, hooksOf, promptText, rulePlaces, shortPath } from '../hooks/observe'
import { addRuns, summarize } from '../hooks/runs'
import { countOf, fillSkill, mentionedSkills, parseReport, parseSteps, pipeline, reportStep, settleSkills, skillPlaces, startSkill, typedSkill } from '../hooks/skills'
import { addWorkflowAgent, applyJournal, endWorkflow, nameWorkflow, parseMeta, phaseStats, startWorkflow } from '../hooks/workflow'
import { bringsPrograms, newRepo, orderRepos, parseShortstat, parseStatus, touchesOf } from '../hooks/workspace'

const titles = (text: string) => parseSteps(text).map(one => one.title)

test('steps come from numbered headings, else the longest list, never from a code fence', () => {
  expect(titles('## Step 1: Look\ntext\n1. a\n2. b\n3. c\n## Step 2: Build it\n')).toEqual(['Look', 'Build it'])
  expect(titles('1. **Read** the code\n2. Write a test: fail first\n\n```\n1. x\n2. y\n3. z\n```')).toEqual(['Read', 'Write a test'])
  expect(titles('- [ ] Một\n- [ ] Hai\n')).toEqual(['Một', 'Hai'])
  expect(titles('```md\n## 1. No\n## 2. No\n```\nprose')).toEqual([])
  expect(titles('1. only one')).toEqual([])
})

test('a reported step closes the ones before it, and the last one closes the skill', () => {
  const text = '1. One\n2. Two\n3. Three\nThen use kit:next-one.'
  let skills = startSkill([], 'kit:first', text, 1000)
  expect(skills[0]?.steps[0]).toMatchObject({ status: 'running', isInferred: true })
  skills = reportStep(skills, { step: 3, status: 'start', title: '', skill: '' }, 5000).skills
  expect(skills[0]?.steps.map(one => one.status)).toEqual(['done', 'done', 'running'])
  expect(skills[0]?.steps[1]?.isInferred).toBe(true)
  expect(pipeline(skills).map(one => one.name)).toEqual(['first', 'next-one'])
  skills = reportStep(skills, { step: 3, status: 'done', title: '', skill: 'first' }, 6000).skills
  expect(skills[0]).toMatchObject({ status: 'done', endedAt: 6000 })
  expect(startSkill(startSkill([], 'a', text, 1), 'a', text, 2).length).toBe(1)
  expect(mentionedSkills('see kit:one and other:two', 'kit:x')).toEqual(['one'])
  expect(parseReport({ step: 0 })).toBe(null)
  expect(parseReport({ step: 1.5 })).toBe(null)
})

const SCRIPT = `export const meta = {
  name: 'review', description: 'x',
  phases: [{ title: 'Review', detail: 'title: "no"' }, { title: "Verify" }],
}
const title = 'nope'`

test('a workflow takes its phases from the script and its agents from the journal', () => {
  expect(parseMeta(SCRIPT)).toEqual({ name: 'review', phases: ['Review', 'Verify'] })
  expect(parseMeta('no meta')).toEqual({ name: '', phases: [] })
  let run = addWorkflowAgent(startWorkflow('call', '', '', 1000), 'a1', 'first', 1000)
  run = nameWorkflow(run, { id: 'wf_1', name: 'x', dir: '/d', script: SCRIPT })
  expect(run.agents[0]).toMatchObject({ phase: 'Review', isInferred: true })
  const journal = [
    '{"type":"started","agentId":"a1","label":"bugs","phase":"Review"}',
    'not json',
    'null',
    '{"type":"result","agentId":"a1","result":{}}',
    '{"type":"started","agentId":"a2","label":"check","phase":"Verify"}',
    '{"type":"started","agen',
  ].join('\n')
  run = applyJournal(run, journal, 3000)
  expect(phaseStats(run).map(one => [one.name, one.status, one.done, one.total])).toEqual([
    ['Review', 'done', 1, 1],
    ['Verify', 'running', 0, 1],
  ])
  expect(run.agents[0]?.isInferred).toBe(false)
  expect(applyJournal(run, journal, 4000).agents.length).toBe(2)
  expect(phaseStats(endWorkflow(run, 'done', 5000)).every(one => one.status === 'done')).toBe(true)
})

const LIMITS = { stalledMs: 120000, stalledShellMs: 600000, retryCount: 3 }
const agent = newAgent({ id: 'a', name: 'worker', type: '', origin: '', runId: '' }, 0)

test('alerts: silence, a longer wait in a shell, a repeated error, a permission', () => {
  const kinds = (one: typeof agent, now: number) => alertsOf([one], now, LIMITS).map(alert => alert.kind)
  expect(kinds(agent, 119999)).toEqual([])
  expect(kinds(agent, 120000)).toEqual(['Stalled'])
  expect(kinds({ ...agent, isInShell: true }, 599999)).toEqual([])
  expect(kinds({ ...agent, isInShell: true }, 600000)).toEqual(['Stalled'])
  expect(kinds({ ...agent, isWaiting: true }, 9999999)).toEqual([])
  expect(kinds({ ...agent, status: 'done' }, 9999999)).toEqual([])
  const open = openCalls([])
  const key = errorKeyOf('Bash', 'exit 1\nmore')
  let one = agent
  for (let at = 0; at < 3; at += 1) one = callEnded(one, key, open, 1000)
  expect(kinds(one, 1000)).toEqual(['Retry loop'])
  expect(kinds(callEnded(one, '', open, 1000), 1000)).toEqual([])
  expect(kinds(callEnded(one, 'Edit: other', open, 1000), 1000)).toEqual([])
  expect(kinds({ ...one, permission: 'Bash ls' }, 1000)).toEqual(['Permission'])
})

test('a command line is shown without its credentials', () => {
  expect(mask('curl -H "Authorization: Bearer abcdefgh12345"')).not.toContain('abcdefgh')
  expect(mask('API_KEY=hunter22 run')).toBe('API_KEY=*** run')
  expect(mask('git clone https://me:pw12@host/x')).not.toContain('pw12')
})

test('text is measured in cells: accents, wide characters, emoji', () => {
  expect(width('Tiếng Việt')).toBe(10)
  expect(width('Tiếng Việt'.normalize('NFD'))).toBe(10)
  expect(width('日本 🚀')).toBe(7)
  expect(clip('日本語', 4)).toBe('日…')
  expect(segsWidth(line([{ text: 'a very long name here', tone: 'normal' }], 12, [{ text: '1:00', tone: 'dim' }]))).toBe(12)
  expect(wrap('một hai ba', 7)).toEqual(['một hai', 'ba'])
  expect(duration(3723000)).toBe('1:02:03')
})

test('repos: paths of calls, git output, worktrees under their main checkout', () => {
  expect(touchesOf('Edit', { file_path: '/r/a.ts' })).toEqual([{ path: '/r/a.ts', isEdit: true, isFile: true }])
  expect(touchesOf('Bash', { command: 'cd "/a b" && git -C /c status; cat /etc/x' }).map(one => one.path)).toEqual(['/a b', '/c'])
  expect(touchesOf('Read', { file_path: 'relative.ts' })).toEqual([])
  expect(parseStatus('# branch.oid 1234567890\n# branch.head main\n# branch.upstream origin/main\n# branch.ab +2 -1\n1 .M x\n? y\n')).toEqual({ branch: 'main', hasUpstream: true, ahead: 2, behind: 1, files: 2 })
  expect(parseStatus('# branch.oid 1234567890\n# branch.head (detached)\n').branch).toBe('1234567')
  expect(parseShortstat(' 3 files changed, 12 insertions(+), 1 deletion(-)')).toEqual({ added: 12, removed: 1 })
  expect(parseShortstat('')).toEqual({ added: 0, removed: 0 })
  const main = { ...newRepo('/m', '/m/.git', 1), isHome: true }
  const tree = newRepo('/m-x', '/m/.git', 3)
  const other = newRepo('/o', '/o/.git', 2)
  expect(orderRepos([tree, other, main]).map(one => [one.repo.root, one.isNested])).toEqual([['/m', false], ['/m-x', true], ['/o', false]])
})

test('runs compare the newest with the average of the ones before', () => {
  const run = (ms: number, at: number) => ({ kind: 'workflow' as const, name: 'w', ms, at })
  expect(summarize(addRuns([run(1000, 1), run(3000, 2)], [run(4000, 3)]))[0]).toMatchObject({ last: 4000, average: 2000, percent: 100, count: 3 })
  expect(summarize([run(1000, 1)])[0]?.percent).toBe(null)
})

test('hooks and prompts are read for what a person would name', () => {
  expect(commandName('bash "$HOME/.claude/hooks/clean.sh" 2>/dev/null --token x')).toBe('clean.sh')
  const found = configuredHooks({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'node /a/b.js' }] }], Odd: 'x' } })
  expect(hooksOf(found)).toEqual([{ event: 'Stop', commands: ['b.js'] }])
  expect(rulePlaces('/u/me/w/r', '/u/me', '/u/me/.cw').map(one => one.path).slice(0, 4)).toEqual(['/u/me/.cw/CLAUDE.md', '/u/me/w/CLAUDE.md', '/u/me/w/.claude/CLAUDE.md', '/u/me/w/CLAUDE.local.md'])
  expect(shortPath('/u/me/x', '/u/me/w', '/u/me')).toBe('~/x')
  expect(promptText('<system-reminder>x</system-reminder>\nlàm đi')).toBe('làm đi')
  expect(promptText('<task-notification><id>1</id></task-notification>')).toBe('')
  expect(promptText('<command-name>/mc</command-name><command-args>add x</command-args>')).toBe('/mc add x')
})

test('a skill is read from its file, a plugin one from where the plugin is installed', () => {
  const roots = { cwd: '/w', home: '/u', config: '/u/.cw' }
  const installed = { plugins: { 'kit@market': [{ installPath: '/p/kit/1' }], 'odd@market': 'x' } }
  expect(skillPlaces('kit:fix', roots, installed)[0]).toBe('/p/kit/1/skills/fix/SKILL.md')
  expect(skillPlaces('fix', roots, null).slice(0, 3)).toEqual(['/w/.claude/skills/fix/SKILL.md', '/w/.claude/commands/fix.md', '/u/.cw/skills/fix/SKILL.md'])
  expect(skillPlaces('../../etc/x', roots, installed)).toEqual([])
  expect(skillPlaces('odd:x', roots, installed).some(one => one.startsWith('/p'))).toBe(false)
  const filled = fillSkill(startSkill([], 'kit:fix', '', 500), 'kit:fix', '1. Yes\n2. Then kit:next')
  expect(filled[0]).toMatchObject({ startedAt: 500, mentions: ['next'] })
  expect(filled[0]?.steps.map(one => one.title)).toEqual(['Yes', 'Then kit:next'])
  expect(typedSkill('/kit:fix now', ['kit:fix'])).toBe('kit:fix')
  expect(typedSkill('/usr/bin is full', ['kit:fix'])).toBe('')
})

test('a skill that never reports a step claims none, and ends with the turn until a report comes', () => {
  const text = '1. One\n2. Two'
  const silent = startSkill([], 'a', text, 1000)
  expect(silent.map(countOf)).toEqual(['≈ ?/2'])
  const { skills, over } = settleSkills(silent, 2000)
  expect(over.length).toBe(1)
  expect(skills[0]).toMatchObject({ status: 'done', endedAt: 2000 })
  expect(skills[0]?.steps.every(one => one.status === 'pending')).toBe(true)
  const back = reportStep(skills, { step: 2, status: 'start', title: '', skill: '' }, 3000).skills
  expect(back[0]).toMatchObject({ status: 'running', endedAt: 0 })
  expect(back.map(countOf)).toEqual(['1/2'])
  expect(settleSkills(back, 4000).over.length).toBe(0)
})

test('a repository that brings programs of its own is not measured', () => {
  const keys = (...all: string[]) => all.map(one => `${one}\0`).join('')
  expect(bringsPrograms(0, keys('global', 'filter.lfs.clean', 'local', 'core.bare'))).toBe(false)
  expect(bringsPrograms(0, keys('global', 'filter.lfs.clean', 'local', 'filter.x.clean'))).toBe(true)
  expect(bringsPrograms(0, keys('local', 'filter.\ufffd\nx.process'))).toBe(true)
  expect(bringsPrograms(0, keys('worktree', 'lfs.extension.a.clean'))).toBe(true)
  expect(bringsPrograms(128, '')).toBe(true)
  expect(bringsPrograms(undefined, '')).toBe(true)
})

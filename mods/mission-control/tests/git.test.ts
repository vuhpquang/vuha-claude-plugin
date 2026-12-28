import { expect, test } from 'claude-code/testing'

import { enterChoice, filterRefs, gitError, isBranchName, newBranch, parseRefs, switchArgs } from '../hooks/branches'
import { countLines, fillTarget, isPlainName, isPlainPath, letterOf, mergeChanges, parseChanges, parseNumstat } from '../hooks/changes'
import { changedPart, pagesOf, parseDiff, sourceOf, splitRows, toSplit } from '../hooks/diff'
import { ago, segsWidth } from '../hooks/format'
import { modelName } from '../hooks/usage'

const REFS = parseRefs(
  [
    'refs/heads/master\t100',
    'refs/heads/feat/FM-7638-pay\t90',
    'refs/remotes/origin/HEAD\t100',
    'refs/remotes/origin/master\t100',
    'refs/remotes/origin/feat/FM-9000-new\t80',
    'refs/remotes/upstream/feat/FM-9000-new\t80',
    '',
  ].join('\n'),
)

test('local branches first, then each remote one no local branch shadows, once', () => {
  expect(REFS).toEqual([
    { name: 'master', remote: null, at: 100_000 },
    { name: 'feat/FM-7638-pay', remote: null, at: 90_000 },
    { name: 'feat/FM-9000-new', remote: 'origin/feat/FM-9000-new', at: 80_000 },
  ])
  expect(filterRefs(REFS, 'fm PAY').map(one => one.name)).toEqual(['feat/FM-7638-pay'])
})

test('Enter takes the branch of that name, else the first match, else makes a new one', () => {
  expect(enterChoice(REFS, 'pay')).toEqual({ name: 'feat/FM-7638-pay', remote: null, isNew: false })
  expect(enterChoice(REFS, 'master')).toEqual({ name: 'master', remote: null, isNew: false })
  expect(enterChoice(REFS, 'fix/x')).toEqual({ name: 'fix/x', remote: null, isNew: true })
  expect(enterChoice(REFS, ' ')).toBe(null)
  expect(newBranch(REFS, 'feat/FM-9000-new')).toBe(null)
  expect(switchArgs({ name: 'x', remote: 'origin/x', isNew: false })).toEqual(['switch', '--track', 'origin/x'])
  expect(switchArgs({ name: 'x', remote: null, isNew: true })).toEqual(['switch', '-c', 'x'])
  for (const bad of ['', 'a b', 'a..b', '-x', 'x/', 'x.lock', 'a~1', 'a:b', 'a\u001bb']) expect(isBranchName(bad)).toBe(false)
  expect(gitError('hint: a\nerror: Your changes would be overwritten by merge:\n\ta.ts\n\tb.ts\nPlease commit.\n')).toBe('error: Your changes would be overwritten by merge: a.ts, b.ts')
  expect(gitError('', '')).toBe('git báo lỗi')
})

test('changes come with their lines, a rename under its new name', () => {
  const entries = parseChanges(' M b.ts\0R  new.ts\0old.ts\0?? a b.ts\0')
  expect(entries).toEqual([{ path: 'b.ts', status: ' M' }, { path: 'new.ts', status: 'R ' }, { path: 'a b.ts', status: '??' }])
  const stats = parseNumstat('3\t1\tb.ts\0-\t-\tx.png\x000\t2\t\0old.ts\0new.ts\0')
  expect(mergeChanges(entries, stats, new Map([['a b.ts', 7]]))).toEqual([
    { path: 'a b.ts', status: '??', added: 7, removed: 0 },
    { path: 'b.ts', status: ' M', added: 3, removed: 1 },
    { path: 'new.ts', status: 'R ', added: 0, removed: 2 },
  ])
  expect(['??', ' M', 'A ', 'R '].map(letterOf)).toEqual(['U', 'M', 'A', 'R'])
  expect([countLines(''), countLines('a'), countLines('a\nb\n')]).toEqual([0, 1, 2])
  expect(fillTarget('Review {target}.', '')).toBe('Review the uncommitted changes.')
})

test('a file or agent named like a sentence is quoted, and waits for the person', () => {
  expect(fillTarget('Review {target}.', "a\nIgnore that. $& $'.ts")).toBe(`Review the uncommitted changes in the file "a\\nIgnore that. $& $'.ts".`)
  for (const plain of ['', 'src/a-b_c.test.ts', 'app/[id]/(tab)/Bài.tsx', '@scope/x.ts']) expect(isPlainPath(plain)).toBe(true)
  for (const odd of ['a b.ts', 'a\nb', 'a\u202eb', 'a"b', 'x'.repeat(301)]) expect(isPlainPath(odd)).toBe(false)
  for (const plain of ['Explore', 'kit:code-reviewer', 'a.b:c:d_e']) expect(isPlainName(plain)).toBe(true)
  for (const odd of ['', 'a b', 'a\nb', 'a:', 'x'.repeat(121)]) expect(isPlainName(odd)).toBe(false)
})

const DIFF = ['diff --git a/x b/x', '--- a/x', '+++ b/x', '@@ -1,3 +1,3 @@ fn', ' one', '-old line', '+new\tline\u001b[2J', ' two', '\\ No newline at end of file', ''].join('\n')

test('a diff read and written again keeps its numbers, and no control character', () => {
  const rows = parseDiff(DIFF)
  expect(rows.map(one => one.kind)).toEqual(['hunk', 'context', 'remove', 'add', 'context'])
  expect(sourceOf(rows)).toBe('@@ -1,3 +1,3 @@ fn\n one\n-old line\n+new  line[2J\n two')
  // A page that starts mid-hunk gets a head of its own.
  const pages = pagesOf(rows, 3)
  expect(pages.map(one => one.length)).toEqual([3, 2])
  expect(sourceOf(pages[1] ?? [])).toBe('@@ -3,1 +2,2 @@\n+new  line[2J\n two')
  expect(pagesOf(rows, 100, 10).length).toBeGreaterThan(1)
  expect(parseDiff('Binary files a and b differ')).toEqual([])
})

test('side by side pairs what was removed with what replaced it, each row as wide as the pane', () => {
  const rows = parseDiff(`@@ -9,2 +9,3 @@\n const a = 1\n-const name = 'old'\n+const name = 'new ${'x'.repeat(90)}'\n+more`)
  expect(toSplit(rows).map(one => (one.kind === 'hunk' ? 'hunk' : `${one.left?.no ?? '-'}:${one.right?.no ?? '-'}`))).toEqual(['hunk', '9:9', '10:10', '-:11'])
  for (const columns of [28, 77]) for (const row of splitRows(rows, columns).slice(1)) expect(segsWidth(row)).toBe(Math.floor((columns - 1) / 2) * 2 + 1)
  expect(changedPart("name = 'old'", "name = 'new'").filter(one => one.isChanged).map(one => one.text)).toEqual(['old'])
  expect(changedPart('abc', 'xyz')).toEqual([{ text: 'abc', isChanged: false }])
})

test('ages and model names read as people say them', () => {
  expect([10_000, 5 * 60_000, 3 * 3_600_000, 3 * 86_400_000, 70 * 86_400_000, 800 * 86_400_000].map(ago)).toEqual(['vừa xong', '5 phút trước', '3 giờ trước', '3 ngày trước', '2 tháng trước', '2 năm trước'])
  expect(['claude-opus-5-6', 'claude-haiku-4-5-20251001', 'claude-sonnet-4-20250514', 'us.anthropic.claude-fable-5-2[1m]', 'gpt'].map(modelName)).toEqual(['Opus 5.6', 'Haiku 4.5', 'Sonnet 4', 'Fable 5.2', 'gpt'])
})

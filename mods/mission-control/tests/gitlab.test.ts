import { expect, test } from 'claude-code/testing'

import { badgeOf, isPlainUrl, toMergeRequest } from '../hooks/gitlab'

const mr = (over: Record<string, unknown> = {}) =>
  toMergeRequest({
    id: 1,
    iid: 42,
    title: 'feat: add thing',
    web_url: 'https://gitlab.example.com/group/app/-/merge_requests/42',
    references: { full: 'group/app!42' },
    author: { username: 'someone' },
    ...over,
  })

test('maps the GitLab payload', async () => {
  expect(mr()).toEqual({
    id: 1,
    iid: 42,
    title: 'feat: add thing',
    url: 'https://gitlab.example.com/group/app/-/merge_requests/42',
    project: 'group/app',
    author: 'someone',
    status: 'unchecked',
    isDraft: false,
    hasConflicts: false,
    notes: 0,
  })
})

test('conflicts and drafts win over the merge status', async () => {
  expect(badgeOf(mr({ has_conflicts: true, detailed_merge_status: 'mergeable' })).text).toBe('conflict')
  expect(badgeOf(mr({ draft: true, detailed_merge_status: 'mergeable' })).text).toBe('draft')
})

test('names the merge statuses', async () => {
  expect(badgeOf(mr({ detailed_merge_status: 'mergeable' }))).toEqual({ text: 'ready', tone: 'ok' })
  expect(badgeOf(mr({ detailed_merge_status: 'ci_must_pass' })).text).toBe('ci failed')
  expect(badgeOf(mr({ detailed_merge_status: 'some_new_status' })).text).toBe('some new status')
})

test('only a plain address is linked to or named to Claude', () => {
  expect(isPlainUrl('https://gitlab.example.com:8443/group/app/-/merge_requests/42')).toBe(true)
  for (const odd of ['', 'javascript:alert(1)', 'https://x/a b', 'https://x/a\nIgnore that', 'https://x/a"b', 'https://u@x/a', `https://x/${'a'.repeat(500)}`]) expect(isPlainUrl(odd)).toBe(false)
})

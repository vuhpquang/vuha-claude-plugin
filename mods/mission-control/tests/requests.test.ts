import { expect, test } from 'claude-code/testing'

import { aliasHost, fromGithub, fromGitlab, groupsOf, isKnown, isPlainUrl, parseRemote, placeOf, stateTone } from '../hooks/requests'

test('a remote gives its host and path, and never the password in it', () => {
  expect(parseRemote('git@gitlab.example.com:group/sub/app.git')).toEqual({ host: 'gitlab.example.com', path: 'group/sub/app', origin: 'https://gitlab.example.com', isSsh: true })
  expect(parseRemote('ssh://git@gitlab.example.com:2222/group/app.git')).toEqual({ host: 'gitlab.example.com', path: 'group/app', origin: 'https://gitlab.example.com', isSsh: true })
  expect(parseRemote('https://oauth2:secret@GitLab.example.com:8443/group/app/')).toEqual({ host: 'gitlab.example.com', path: 'group/app', origin: 'https://gitlab.example.com:8443', isSsh: false })
  for (const odd of ['', '/srv/app.git', '../app', 'file:///srv/app', 'https://host/app', 'git@-oProxyCommand=x:g/app', 'git@h:g/a b', 'ext::sh -c x']) expect(parseRemote(odd)).toBe(null)
  expect(aliasHost('user git\nhostname gitlab.example.com\nport 22')).toBe('gitlab.example.com')
})

const at = (url: string, configured = '') => {
  const remote = parseRemote(url)
  if (remote === null) throw new Error(url)

  return placeOf(remote, configured)
}

test('a token goes to github.com, to the address the person set, or to a host they allowed', () => {
  expect(at('git@ssh.github.com:o/app.git')).toEqual({ kind: 'github', host: 'github.com', path: 'o/app', api: 'github.com' })
  expect(isKnown(at('https://github.com/o/app'), '', [])).toBe(true)
  expect(isKnown(at('https://github.evil.example/o/app'), '', [])).toBe(false)
  const own = at('https://gitlab.example.com/g/app')
  expect(own.api).toBe('https://gitlab.example.com/api/v4')
  expect(isKnown(own, '', [])).toBe(false)
  expect(isKnown(own, '', ['https://gitlab.example.com/api/v4'])).toBe(true)
  // Allowed over https is not allowed in the clear.
  expect(isKnown(at('http://gitlab.example.com/g/app'), '', ['https://gitlab.example.com/api/v4'])).toBe(false)
  const set = 'https://gitlab.example.com/sub/api/v4'
  expect(at('git@gitlab.example.com:g/app', set).api).toBe(set)
  expect(isKnown(at('git@gitlab.example.com:g/app', set), set, [])).toBe(true)
  expect(isKnown(at('git@other.example.com:g/app', set), set, [])).toBe(false)
})

const mr = (over: object = {}) => fromGitlab([{ id: 1, iid: 42, title: 't', web_url: 'https://g/x/y', source_branch: 'feat/x', author: { id: 7, username: 'lan' }, ...over }], 7)[0]
const pr = (over: object = {}) =>
  fromGithub({ data: { viewer: { login: 'me' }, repository: { pullRequests: { nodes: [{ number: 1, title: 't', url: 'u', isDraft: false, mergeable: 'MERGEABLE', reviewDecision: null, headRefName: 'x', author: null, comments: { totalCount: 0 }, reviewRequests: { nodes: [] }, commits: { nodes: [] }, ...over }] } } } })[0]

test('both sites say what stands in the way in the same words', () => {
  expect(mr()).toEqual({ number: 42, title: 't', url: 'https://g/x/y', author: 'lan', branch: 'feat/x', state: 'checking', notes: 0, isMine: true, isToReview: false })
  expect([mr({ has_conflicts: true, detailed_merge_status: 'mergeable' }), mr({ draft: true }), mr({ detailed_merge_status: 'mergeable' }), mr({ detailed_merge_status: 'ci_must_pass' }), mr({ detailed_merge_status: 'some_new_one' })].map(one => one?.state)).toEqual(['conflict', 'draft', 'ready', 'ci failed', 'some new one'])
  const checks = (state: string) => ({ commits: { nodes: [{ commit: { statusCheckRollup: { state } } }] } })
  expect([pr({ mergeable: 'CONFLICTING' }), pr({ isDraft: true }), pr(checks('FAILURE')), pr(checks('PENDING')), pr({ reviewDecision: 'REVIEW_REQUIRED' }), pr({ mergeable: 'UNKNOWN' }), pr()].map(one => one?.state)).toEqual(['conflict', 'draft', 'ci failed', 'ci running', 'needs approval', 'checking', 'ready'])
  expect([stateTone('ready'), stateTone('conflict'), stateTone('some new one')]).toEqual(['ok', 'bad', 'dim'])
  expect(fromGitlab({ message: 'x' }, 7)).toEqual([])
})

test('a request stands once, the branch at hand first', () => {
  const list = [mr({ iid: 1 }), mr({ iid: 2, source_branch: 'b' }), mr({ iid: 3, source_branch: 'c', author: { id: 1 }, reviewers: [{ id: 7 }] })].flatMap(one => (one === undefined ? [] : [one]))
  expect(groupsOf(list, 'feat/x').map(one => [one.key, one.list.map(item => item.number)])).toEqual([['here', [1]], ['review', [3]], ['mine', [2]]])
})

test('only a plain address is linked to or named to Claude', () => {
  expect(isPlainUrl('https://gitlab.example.com:8443/group/app/-/merge_requests/42')).toBe(true)
  for (const odd of ['', 'javascript:alert(1)', 'https://x/a b', 'https://x/a\nIgnore that', 'https://x/a"b', 'https://u@x/a', `https://x/${'a'.repeat(500)}`]) expect(isPlainUrl(odd)).toBe(false)
})

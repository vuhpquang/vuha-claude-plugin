// The merge or pull requests of the repository at hand, read only when asked for.
import type { MergeRequest, Place } from '../types'
import type { Tone } from './format'

const HOST = /^\w[\w.-]*$/
const PATH = /^[\w.~-]+(?:\/[\w.~-]+)+$/

export type Remote = { host: string; path: string; origin: string; isSsh: boolean }

// `git@host:group/app.git`, `ssh://git@host:22/group/app.git` or `https://host/group/app.git`.
// A name or token in the address is left behind.
export const parseRemote = (url: string): Remote | null => {
  const web = /^(https?|ssh):\/\/(?:[^@/]*@)?([^/:]+)(:\d+)?\/(.+)$/.exec(url.trim())
  const short = web === null ? /^(?:[^@/:]+@)?([^/:]+):(?!\/\/)(.+)$/.exec(url.trim()) : null
  const scheme = web?.[1] ?? 'ssh'
  const host = (web?.[2] ?? short?.[1] ?? '').toLowerCase()
  const path = (web?.[4] ?? short?.[2] ?? '').replace(/^\/+|\/+$/g, '').replace(/\.git$/, '')
  if (!HOST.test(host) || !PATH.test(path)) return null
  const isSsh = scheme === 'ssh'

  return { host, path, isSsh, origin: isSsh ? `https://${host}` : `${scheme}://${host}${web?.[3] ?? ''}` }
}

// `ssh -G` says which machine an alias of ~/.ssh/config stands for.
export const aliasHost = (stdout: string) => /^hostname (\S+)$/m.exec(stdout)?.[1] ?? ''

const hostOf = (url: string) => /^https?:\/\/([^/:]+)/i.exec(url)?.[1]?.toLowerCase() ?? ''

// `api` is where a token would go. An address the person set wins over one the remote implies.
export const placeOf = (remote: Remote, configured: string): Place => {
  // Both sites answer git over port 443 under a name of its own.
  const host = { 'ssh.github.com': 'github.com', 'altssh.gitlab.com': 'gitlab.com' }[remote.host] ?? remote.host
  const { path } = remote
  const origin = host === remote.host ? remote.origin : `https://${host}`
  if (host === 'github.com' || /(^|\.)github\./.test(host) || host.endsWith('.ghe.com')) return { kind: 'github', host, path, api: host }
  const isSet = hostOf(configured) === host

  return { kind: 'gitlab', host, path, api: isSet ? configured.replace(/\/+$/, '') : `${origin}/api/v4` }
}

// github.com is asked through gh, which keeps a token of its own for it, and a set
// address is the person's word. Any other host is one the repository chose.
export const isKnown = ({ kind, host, api }: Place, configured: string, trusted: readonly string[]) =>
  (kind === 'github' && host === 'github.com') || (kind === 'gitlab' && configured !== '' && api === configured.replace(/\/+$/, '')) || trusted.includes(api)

// ------------------------------------------------------------- GitLab

type GitlabMr = {
  id: number
  iid: number
  title: string
  web_url: string
  source_branch?: string
  draft?: boolean
  has_conflicts?: boolean
  user_notes_count?: number
  detailed_merge_status?: string
  author?: { id?: number; username?: string }
  reviewers?: { id?: number }[]
}

const GITLAB: Record<string, string> = {
  conflict: 'conflict',
  draft_status: 'draft',
  mergeable: 'ready',
  ci_still_running: 'ci running',
  unchecked: 'checking',
  preparing: 'checking',
  ci_must_pass: 'ci failed',
  discussions_not_resolved: 'open threads',
  not_approved: 'needs approval',
  requested_changes: 'changes requested',
  need_rebase: 'needs rebase',
}

export const fromGitlab = (list: unknown, me: number): MergeRequest[] =>
  (Array.isArray(list) ? (list as GitlabMr[]) : []).map(one => {
    const status = one.detailed_merge_status ?? 'unchecked'

    return {
      number: one.iid,
      title: one.title,
      url: one.web_url,
      author: one.author?.username ?? '',
      branch: one.source_branch ?? '',
      state: one.has_conflicts === true ? 'conflict' : one.draft === true ? 'draft' : (GITLAB[status] ?? status.replaceAll('_', ' ')),
      notes: one.user_notes_count ?? 0,
      isMine: one.author?.id === me,
      isToReview: (one.reviewers ?? []).some(who => who.id === me),
    }
  })

// ------------------------------------------------------------- GitHub

export const GITHUB_QUERY = `query($owner: String!, $name: String!) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 50, orderBy: { field: UPDATED_AT, direction: DESC }) {
      nodes {
        number title url isDraft mergeable reviewDecision headRefName
        author { login }
        comments { totalCount }
        reviewRequests(first: 20) { nodes { requestedReviewer { ... on User { login } } } }
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
      }
    }
  }
}`

type GithubPr = {
  number: number
  title: string
  url: string
  isDraft: boolean
  mergeable: string
  reviewDecision: string | null
  headRefName: string
  author: { login: string } | null
  comments: { totalCount: number }
  reviewRequests: { nodes: { requestedReviewer: { login?: string } | null }[] }
  commits: { nodes: { commit: { statusCheckRollup: { state: string } | null } }[] }
}

const githubState = (one: GithubPr) => {
  const checks = one.commits.nodes[0]?.commit.statusCheckRollup?.state ?? ''
  if (one.mergeable === 'CONFLICTING') return 'conflict'
  if (one.isDraft) return 'draft'
  if (checks === 'FAILURE' || checks === 'ERROR') return 'ci failed'
  if (checks === 'PENDING' || checks === 'EXPECTED') return 'ci running'
  if (one.reviewDecision === 'CHANGES_REQUESTED') return 'changes requested'
  if (one.reviewDecision === 'REVIEW_REQUIRED') return 'needs approval'

  return one.mergeable === 'MERGEABLE' ? 'ready' : 'checking'
}

export const fromGithub = (answer: unknown): MergeRequest[] => {
  const { data } = answer as { data: { viewer: { login: string }; repository: { pullRequests: { nodes: GithubPr[] } } } }

  return data.repository.pullRequests.nodes.map(one => ({
    number: one.number,
    title: one.title,
    url: one.url,
    author: one.author?.login ?? '',
    branch: one.headRefName,
    state: githubState(one),
    notes: one.comments.totalCount,
    isMine: one.author?.login === data.viewer.login,
    isToReview: one.reviewRequests.nodes.some(who => who.requestedReviewer?.login === data.viewer.login),
  }))
}

// ------------------------------------------------------------- shown

const TONES: Record<string, Tone> = {
  conflict: 'bad',
  'ci failed': 'bad',
  'changes requested': 'bad',
  ready: 'ok',
  'ci running': 'warn',
  checking: 'warn',
  'open threads': 'warn',
  'needs rebase': 'warn',
  'needs approval': 'info',
}

export const stateTone = (state: string): Tone => TONES[state] ?? 'dim'

// Each request stands once, under the first of these it fits.
export const groupsOf = (list: readonly MergeRequest[], branch: string): { key: string; title: string; list: MergeRequest[] }[] => {
  const of = (one: MergeRequest) => (branch !== '' && one.branch === branch ? 'here' : one.isToReview ? 'review' : one.isMine ? 'mine' : 'other')

  return [
    { key: 'here', title: 'Nhánh này' },
    { key: 'review', title: 'Chờ bạn review' },
    { key: 'mine', title: 'Của bạn' },
    { key: 'other', title: 'Đang mở khác' },
  ].map(group => ({ ...group, list: list.filter(one => of(one) === group.key) })).filter(group => group.list.length > 0)
}

// The server writes the address: only a plain one is linked to, or named to Claude.
export const isPlainUrl = (url: string) => url.length <= 500 && /^https?:\/\/[\w.:-]+\/[\w./~%-]+$/.test(url)

import type { RecentFile, Repo } from '../types'

const READS = new Set(['Read', 'NotebookRead'])
const EDITS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

export type Touch = { path: string; isEdit: boolean; isFile: boolean }

// The absolute paths a call works on. A shell line counts only for a folder it
// enters (`cd`, `git -C`): any other path in it may be an argument of anything.
export const touchesOf = (tool: string, input: Record<string, unknown>): Touch[] => {
  const file = input.file_path ?? input.notebook_path
  if (typeof file === 'string' && file.startsWith('/') && (READS.has(tool) || EDITS.has(tool))) {
    return [{ path: file, isEdit: EDITS.has(tool), isFile: true }]
  }
  if (tool === 'Bash' && typeof input.command === 'string') {
    const found = input.command.matchAll(/(?:^|[\s;&|(])(?:cd|git\s+-C)\s+(?:"(\/[^"]+)"|'(\/[^']+)'|(\/[^\s;&|)]+))/g)

    return [...new Set([...found].map(match => match[1] ?? match[2] ?? match[3] ?? ''))].map(path => ({ path, isEdit: false, isFile: false }))
  }

  return []
}

export const folderOf = (touch: Touch) => (touch.isFile ? touch.path.slice(0, Math.max(1, touch.path.lastIndexOf('/'))) : touch.path)

const lastParts = (path: string, count: number) => path.split('/').filter(Boolean).slice(-count).join('/')

export const newRepo = (root: string, commonDir: string, now: number): Repo => {
  const main = commonDir.endsWith('/.git') ? commonDir.slice(0, -5) : ''

  return {
    root,
    name: lastParts(root, 1),
    parent: main !== '' && main !== root ? main : '',
    branch: '',
    added: 0,
    removed: 0,
    files: -1,
    reads: 0,
    edits: 0,
    isHome: false,
    isPinned: false,
    at: now,
  }
}

export const upsertRepo = (repos: readonly Repo[], repo: Repo, patch: (repo: Repo) => Repo = one => one): Repo[] =>
  repos.some(one => one.root === repo.root) ? repos.map(one => (one.root === repo.root ? patch(one) : one)) : [...repos, patch(repo)].slice(-30)

// Home first, then by last use, each worktree under its main checkout.
export const orderRepos = (repos: readonly Repo[]): { repo: Repo; isNested: boolean }[] => {
  const rank = (one: Repo) => (one.isHome ? Infinity : one.at)
  const tops = repos.filter(one => one.parent === '' || !repos.some(other => other.root === one.parent)).sort((a, b) => rank(b) - rank(a))

  return tops.flatMap(top => [
    { repo: top, isNested: false },
    ...repos.filter(one => one.parent === top.root).sort((a, b) => b.at - a.at).map(repo => ({ repo, isNested: true })),
  ])
}

// Looking at a repository must not run what its own config names: no hook,
// fsmonitor or embedded bare repository, no index refresh, no fetch of missing objects.
export const gitIn = (folder: string) => [
  'git', '--no-optional-locks',
  '-c', 'safe.bareRepository=explicit', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'diff.autoRefreshIndex=false',
  '-C', folder,
]

export const GIT_ENV = { GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' }

export const CONFIG_KEYS = ['config', '--list', '--show-scope', '--name-only', '-z']

// `status` and `diff` run a file's filter, and Git LFS the programs its own keys
// name. Set by the person they are theirs; brought by the repository, not to be run.
// With -z the list reads scope, key, scope, key.
export const bringsPrograms = (exitCode: number | undefined, stdout: string) => {
  if (exitCode !== 0) return true
  const parts = stdout.split('\0')
  for (let at = 0; at + 1 < parts.length; at += 2) {
    if (parts[at] !== 'system' && parts[at] !== 'global' && parts[at] !== 'command' && /^(filter|lfs)\./i.test(parts[at + 1] ?? '')) return true
  }

  return false
}

export const parseStatus = (stdout: string) => {
  const rows = stdout.split('\n').filter(one => one !== '')
  const head = rows.find(one => one.startsWith('# branch.head '))?.slice(14) ?? ''
  const sync = /^# branch\.ab \+(\d+) -(\d+)$/.exec(rows.find(one => one.startsWith('# branch.ab ')) ?? '')
  const oid = rows.find(one => one.startsWith('# branch.oid '))?.slice(13, 20) ?? ''

  return { branch: head === '(detached)' ? oid : head, hasUpstream: rows.some(one => one.startsWith('# branch.upstream ')), ahead: Number(sync?.[1] ?? 0), behind: Number(sync?.[2] ?? 0), files: rows.filter(one => !one.startsWith('#')).length }
}

export const parseShortstat = (stdout: string) => ({
  added: Number(/(\d+) insertion/.exec(stdout)?.[1] ?? 0),
  removed: Number(/(\d+) deletion/.exec(stdout)?.[1] ?? 0),
})

export const addFile = (files: readonly RecentFile[], file: RecentFile): RecentFile[] =>
  // A file edited stays edited when it is read again.
  [{ ...file, isEdit: file.isEdit || files.some(one => one.path === file.path && one.isEdit) }, ...files.filter(one => one.path !== file.path)].slice(0, 80)

export const changedLines = (repos: readonly Repo[]) => repos.reduce((most, one) => Math.max(most, one.added + one.removed), 0)

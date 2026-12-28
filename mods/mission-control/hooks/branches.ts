import type { BranchRef } from '../types'

export const REF_FORMAT = '--format=%(refname)%09%(committerdate:unix)'
// Big monorepos carry tens of thousands of remote branches: every local one, the newest remotes.
export const MAX_REMOTE_REFS = 3000

// Local branches first; a remote one shows only when no local branch has its name.
export const parseRefs = (stdout: string): BranchRef[] => {
  const locals: BranchRef[] = []
  const remotes: BranchRef[] = []
  for (const row of stdout.split('\n')) {
    const [ref = '', seconds = ''] = row.split('\t')
    const at = (Number(seconds) || 0) * 1000
    if (ref.startsWith('refs/heads/')) locals.push({ name: ref.slice(11), remote: null, at })
    else if (ref.startsWith('refs/remotes/')) {
      const remote = ref.slice(13)
      const name = remote.includes('/') ? remote.slice(remote.indexOf('/') + 1) : ''
      if (name !== '' && name !== 'HEAD') remotes.push({ name, remote, at })
    }
  }
  const seen = new Set(locals.map(one => one.name))

  return [...locals, ...remotes.filter(one => !seen.has(one.name) && seen.add(one.name))]
}

// Every word of the filter is in the name, in any order and case.
export const filterRefs = (refs: readonly BranchRef[], filter: string): BranchRef[] => {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean)

  return refs.filter(one => words.every(word => one.name.toLowerCase().includes(word)))
}

// What `git check-ref-format --branch` would refuse is not offered.
export const isBranchName = (name: string) => name !== '' && !/[\s~^:?*[\\\p{C}]|\.\.|@\{|\/\/|^[-/.]|[/.]$|\.lock$/u.test(name)

export type Choice = { name: string; remote: string | null; isNew: boolean }

export const newBranch = (refs: readonly BranchRef[], filter: string): Choice | null => {
  const name = filter.trim()

  return isBranchName(name) && !refs.some(one => one.name === name) ? { name, remote: null, isNew: true } : null
}

// What Enter does: the branch of that very name, else the first that matches, else a new one.
export const enterChoice = (refs: readonly BranchRef[], filter: string): Choice | null => {
  if (filter.trim() === '') return null
  const found = refs.find(one => one.name === filter.trim()) ?? filterRefs(refs, filter)[0]

  return found === undefined ? newBranch(refs, filter) : { name: found.name, remote: found.remote, isNew: false }
}

export const switchArgs = ({ name, remote, isNew }: Choice) => (isNew ? ['switch', '-c', name] : remote === null ? ['switch', name] : ['switch', '--track', remote])

// The first line git printed that says what went wrong, with the files it names under it.
export const gitError = (stderr: string, stdout = '') => {
  const lines = `${stderr}\n${stdout}`.split('\n').filter(one => one.trim() !== '')
  const at = Math.max(0, lines.findIndex(one => /^(error|fatal):/i.test(one)))
  const rest = lines.slice(at + 1)
  const end = rest.findIndex(one => !one.startsWith('\t'))
  const names = (end < 0 ? rest : rest.slice(0, end)).map(one => one.trim())
  const more = names.length > 3 ? ` +${names.length - 3} file` : ''

  return [lines[at]?.trim() ?? 'git báo lỗi', names.slice(0, 3).join(', ') + more].filter(Boolean).join(' ')
}

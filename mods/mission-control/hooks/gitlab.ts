import type { MergeRequest } from '../types'
import type { Tone } from './format'

export type GitlabMr = {
  id: number
  iid: number
  title: string
  web_url: string
  draft?: boolean
  has_conflicts?: boolean
  user_notes_count?: number
  detailed_merge_status?: string
  author?: { username?: string }
  references?: { full?: string }
}

export const toMergeRequest = (mr: GitlabMr): MergeRequest => ({
  id: mr.id,
  iid: mr.iid,
  title: mr.title,
  url: mr.web_url,
  project: (mr.references?.full ?? '').replace(/!\d+$/, ''),
  author: mr.author?.username ?? '',
  status: mr.detailed_merge_status ?? 'unchecked',
  isDraft: mr.draft === true,
  hasConflicts: mr.has_conflicts === true,
  notes: mr.user_notes_count ?? 0,
})

const STATUS: Record<string, { text: string; tone: Tone }> = {
  mergeable: { text: 'ready', tone: 'ok' },
  ci_still_running: { text: 'ci running', tone: 'warn' },
  checking: { text: 'checking', tone: 'warn' },
  unchecked: { text: 'checking', tone: 'warn' },
  ci_must_pass: { text: 'ci failed', tone: 'bad' },
  discussions_not_resolved: { text: 'open threads', tone: 'warn' },
  not_approved: { text: 'needs approval', tone: 'info' },
  need_rebase: { text: 'needs rebase', tone: 'warn' },
}

// GitLab's detailed_merge_status in a few words; a conflict or a draft says more.
export const badgeOf = ({ hasConflicts, isDraft, status }: MergeRequest): { text: string; tone: Tone } => {
  if (hasConflicts || status === 'conflict') return { text: 'conflict', tone: 'bad' }
  if (isDraft || status === 'draft_status') return { text: 'draft', tone: 'dim' }

  return STATUS[status] ?? { text: status.replaceAll('_', ' '), tone: 'dim' }
}

// The server writes the address: only a plain one is linked to, or named to Claude.
export const isPlainUrl = (url: string) => url.length <= 500 && /^https?:\/\/[\w.:-]+\/[\w./~%-]+$/.test(url)

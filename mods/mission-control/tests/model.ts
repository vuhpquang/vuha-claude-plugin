// A session with everything going on at once and long names in every place.
import { newAgent } from '../hooks/agents'
import { parseDiff } from '../hooks/diff'
import { EMPTY_SESSION, EMPTY_VIEW } from '../hooks/observe'
import { startSkill } from '../hooks/skills'
import type { Model } from '../hooks/view'
import { applyJournal, startWorkflow } from '../hooks/workflow'
import { newRepo } from '../hooks/workspace'

const LONG = 'một cái tên rất dài để thử cắt chữ 日本語 🚀 và còn dài nữa cho chắc ăn vượt quá mọi độ rộng của pane'
const AT = 1_000_000

const request = (number: number, title: string, more = {}) => ({ number, title, url: `https://gitlab.example.com/g/app/-/merge_requests/${number}`, author: title, branch: `feat/${title}`, state: 'ci failed', notes: 3, isMine: false, isToReview: false, ...more })

export const full = (): Model => {
  const journal = Array.from({ length: 14 }, (_, index) =>
    JSON.stringify({ type: 'started', agentId: `w${index}`, label: index === 3 ? LONG : `finder ${index}`, phase: index < 3 ? 'Scan' : 'Verify each finding' }),
  )
  const run = applyJournal(
    startWorkflow('c', LONG, `export const meta = { name: 'review-changes', phases: [{ title: 'Scan' }, { title: 'Verify each finding' }, { title: 'Report' }] }`, AT - 90000),
    [...journal, ...[0, 1, 2, 4].map(index => JSON.stringify({ type: 'result', agentId: `w${index}` }))].join('\n'),
    AT - 60000,
  )
  const agent = (id: string, patch = {}) => ({ ...newAgent({ id, name: `${id} ${LONG}`, type: 'Explore', origin: 'skill: x', runId: '' }, AT - 200000), lastAt: AT, tokens: 51000, lastTool: LONG, model: 'claude-opus-5-6', effort: 'xhigh', ...patch })

  return {
    session: { ...EMPTY_SESSION, id: 's', cwd: '/repo/home', goal: LONG, turn: 4, turnStartedAt: AT - 5000, isWorking: true, effort: 'xhigh' },
    usage: {
      model: 'Opus 5.6', totalTokens: 234_200, maxTokens: 1_000_000, percentage: 23, compactsAt: 967_000, costUsd: 1.234, startedAt: AT - 3_800_000,
      rateLimits: [{ kind: 'five_hour', percentUsed: 10.4 }, { kind: 'seven_day', percentUsed: 82, resetsAt: AT + 3 * 86_400_000 }],
      rows: [
        { name: 'System prompt', tokens: 4200, color: 'promptBorder', kind: 'used' },
        { name: 'System tools', tokens: 30_000, color: 'inactive', kind: 'used' },
        { name: 'Custom agents', tokens: 0, color: 'permission', kind: 'used' },
        { name: 'Messages', tokens: 200_000, color: 'purple_FOR_SUBAGENTS_ONLY', kind: 'used' },
        { name: 'Free space', tokens: 732_800, color: 'promptBorder', kind: 'free' },
        { name: 'Autocompact buffer', tokens: 33_000, color: 'inactive', kind: 'buffer' },
      ],
    },
    skills: startSkill(startSkill([], 'kit:first', `1. ${LONG}\n2. Hai`, AT - 9000), 'kit:second', '1. Một\n2. Hai\nkit:third', AT - 5000),
    workflows: [run],
    agents: [agent('main', { permission: `Bash ${LONG}` }), agent('a', { lastAt: AT - 200000 }), agent('b', { errorKey: LONG, errorCount: 3 }), agent('c', { status: 'done', endedAt: AT })],
    skillCatalog: [
      { id: 'kit:first', name: 'first', set: 'kit', description: LONG, path: '~/.claude/plugins/kit/skills/first/SKILL.md' },
      { id: 'own', name: 'own', set: '', description: '', path: '.claude/skills/own/SKILL.md' },
    ],
    agentCatalog: [{ id: 'Explore', name: 'Explore', set: 'kit', description: `${LONG}\n${LONG}`, path: '~/.claude/plugins/kit/agents/Explore.md' }],
    servers: [
      { name: 'claude.ai Gmail', scope: 'claudeai', state: 'connected' },
      { name: LONG, scope: 'user', state: 'connected' },
      { name: `plugin:kit:${LONG}`, scope: 'plugin', state: 'failed' },
      { name: 'slow', scope: 'project', state: 'pending' },
      { name: 'claude.ai Slack', scope: 'claudeai', state: 'needs-auth' },
      { name: 'off', scope: 'local', state: 'disabled' },
    ],
    mcpTools: [{ name: 'mcp__claude_ai_Gmail__reply', description: LONG }, { name: `mcp__claude_ai_Gmail__${LONG}`, description: LONG }],
    mcpUses: { mcp__claude_ai_Gmail__reply: 3 },
    rules: [{ path: LONG, kind: 'Project', body: `${LONG}\n\n${LONG}` }],
    hooks: [{ event: 'PreToolUse', commands: [LONG] }],
    repos: [{ ...newRepo('/repo/home', '/repo/home/.git', AT), isHome: true, branch: LONG, added: 500, files: 3, edits: 1 }, newRepo(`/repo/${LONG}`, '/repo/home/.git', AT)],
    changes: { root: '/repo/home', note: '', diffs: 1, files: [{ path: `src/${LONG}/a.ts`, status: ' M', added: 3, removed: 1 }, { path: 'new.ts', status: '??', added: 900, removed: 0 }] },
    diff: { path: 'new.ts', rows: parseDiff(`@@ -1,2 +1,2 @@ ${LONG}\n const a = 1\n-const b = '${LONG}'\n+const b = '${LONG}!'`) },
    branches: { root: '/repo/home', busy: '', error: LONG, list: [{ name: 'main', remote: null, at: AT }, { name: LONG, remote: null, at: AT - 86_400_000 }, { name: 'feat/x', remote: 'origin/feat/x', at: 0 }] },
    mrs: { root: '/repo/home', place: { kind: 'gitlab', host: 'gitlab.example.com', path: `g/${LONG}`, api: 'https://gitlab.example.com/api/v4' }, isKnown: true, at: AT, isLoading: true, error: LONG, list: [request(1, LONG, { isMine: true }), request(2, 'fix', { isToReview: true }), request(3, LONG)] },
    files: [{ path: `/repo/home/${LONG}`, root: '/repo/home', isEdit: true, at: AT }],
    plan: { goal: LONG, steps: [{ title: LONG, status: 'done', note: LONG }, { title: 'Hai', status: 'in_progress' }, ...Array.from({ length: 8 }, (_, index) => ({ title: `Bước ${index} ${LONG}`, status: 'pending' as const }))] },
    backlog: {
      source: 'backlog/tasks',
      statuses: ['To Do', 'In Progress', 'Done'],
      total: 9,
      tasks: ['To Do', 'In Progress', 'Done', 'Blocked'].map((status, index) => ({
        id: `TASK-${index}`, title: LONG, status, priority: 'high', ordinal: null, description: `${LONG}\n${LONG}`, checks: [{ text: LONG, isDone: true }], path: `backlog/tasks/${LONG}.md`,
      })),
    },
    atlas: { root: '/repo/home', files: 40 },
    chat: [{ who: 'You', text: LONG, at: AT }, { who: 'Claude', text: `${LONG}\n\n${LONG}`, at: AT }],
    runs: [1, 2, 3].map(index => ({ kind: 'workflow' as const, name: LONG, ms: index * 60000, at: AT })),
    others: [{ id: 'o', name: LONG, state: 'Waiting: permission', startedAt: AT - 1000, at: AT }],
    resumable: [{ id: '0f3c9a2e-1111-4a5b-9c8d-7e6f5a4b3c2d', title: 'sửa lỗi build iOS', at: AT - 3600000, size: 4096 }],
    view: { ...EMPTY_VIEW, message: 1, task: 'TASK-1', isDoneShown: true },
    now: AT,
    limits: { stalledMs: 120000, stalledShellMs: 600000, retryCount: 3 },
    reviewLines: 300,
    contextPercent: 20,
    prompts: { review: 'Review {target}.', commit: 'Commit.' },
  }
}

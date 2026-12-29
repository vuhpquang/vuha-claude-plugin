export type Status = 'pending' | 'running' | 'done' | 'failed'

export type Step = {
  title: string
  status: Status
  startedAt: number
  endedAt: number
  /** Worked out by the mod, not reported by Claude. */
  isInferred: boolean
}

export type Skill = {
  /** `superpowers:brainstorming` */
  id: string
  name: string
  /** The plugin it belongs to, or '' for one of the person's own. */
  set: string
  status: Status
  startedAt: number
  endedAt: number
  steps: Step[]
  /** Skills of the same set its text names: what probably comes next. */
  mentions: string[]
}

export type WorkflowAgent = {
  id: string
  label: string
  phase: string
  status: Status
  startedAt: number
  endedAt: number
  /** The phase is a guess: the run's journal did not name it. */
  isInferred: boolean
}

export type Workflow = {
  /** The Workflow call's id until the run's own is known. */
  id: string
  callId: string
  name: string
  phases: string[]
  status: Status
  startedAt: number
  endedAt: number
  dir: string
  agents: WorkflowAgent[]
}

export type Agent = {
  id: string
  name: string
  type: string
  /** `skill: x`, `workflow: x` or '' */
  origin: string
  runId: string
  status: Status
  startedAt: number
  endedAt: number
  tokens: number
  lastTool: string
  /** The id of the model it runs on, and how hard that thinks; from its latest request. */
  model?: string
  effort?: string
  lastAt: number
  isInShell: boolean
  /** Inside a call that waits on others: an agent, a workflow, the person. */
  isWaiting: boolean
  errorKey: string
  errorCount: number
  /** What it waits for the person to allow, or ''. */
  permission: string
}

/** An instruction file found where Claude Code looks for one; `body` is its start. */
export type Rule = { path: string; kind: string; body?: string }

/** A skill, command or agent the person can use, read from its file on disk. */
export type CatalogEntry = {
  /** `superpowers:brainstorming`, or the bare name for one of the person's own. */
  id: string
  name: string
  /** The plugin it belongs to, or '' for one of the person's own. */
  set: string
  description: string
  /** From the project's root or home, as shortPath shows it. */
  path: string
  /** The model an agent's file names. */
  model?: string
}

/** An MCP server of the session, as the engine reports it. */
export type McpServer = {
  /** As /mcp lists it. */
  name: string
  /** Where it was configured (`user`, `project`, `plugin`, `claudeai`), or '' when the engine does not say. */
  scope: string
  state: 'connected' | 'pending' | 'failed' | 'needs-auth' | 'disabled'
}

/** `mcp__<server>__<tool>` and what it does. */
export type McpTool = { name: string; description: string }

/** A settings hook event and what is configured on it. */
export type HookEvent = { event: string; commands: string[] }

export type Repo = {
  root: string
  name: string
  /** The main checkout's root when this one is a worktree, or ''. */
  parent: string
  branch: string
  added: number
  removed: number
  /** Changed files; -1 while not measured. */
  files: number
  /** Commits its upstream lacks, and those it lacks of its upstream. */
  ahead?: number
  behind?: number
  /** The branch has one to pull from; absent while not measured. */
  hasUpstream?: boolean
  reads: number
  edits: number
  isHome: boolean
  isPinned: boolean
  at: number
}

/** An uncommitted file; `status` is git's two letters (`M `, ` M`, `??`). */
export type FileChange = { path: string; status: string; added: number; removed: number }

/** The uncommitted files of the session's repository. */
export type Changes = {
  /** The repository they were read in; '' before the first read. */
  root: string
  files: FileChange[]
  /** Why there is no list, or ''. */
  note: string
  /** How many diffs were read: their rows are kept outside the state, and this draws them. */
  diffs: number
}

export type BranchRef = {
  name: string
  /** `origin/feat/x` for a branch only a remote has; null for a local one. */
  remote: string | null
  /** When its last commit was made. */
  at: number
}

export type Branches = {
  /** The repository they were read in; '' before the first read. */
  root: string
  list: BranchRef[]
  busy: '' | 'switch' | 'fetch' | 'pull'
  /** What git last refused, or ''. */
  error: string
}

/** Where the session's repository is hosted, from its git remote. */
export type Place = {
  kind: 'github' | 'gitlab'
  host: string
  /** `group/app`, as the host names it. */
  path: string
  /** Where a token would be sent: the address of GitLab's API, or GitHub's host. */
  api: string
}

export type MergeRequest = {
  number: number
  title: string
  url: string
  author: string
  /** The branch it would merge. */
  branch: string
  /** What stands in its way, in a few words; `ready` when nothing does. */
  state: string
  notes: number
  isMine: boolean
  isToReview: boolean
}

/** The open merge requests of the session's repository, as they were when last asked for. */
export type MergeRequests = {
  /** The repository `place` was read for; '' before the first read. */
  root: string
  place: Place | null
  /** The person let their token go to that place. */
  isKnown: boolean
  list: MergeRequest[]
  /** When they were last read; 0 before the first read. */
  at: number
  isLoading: boolean
  /** Why the latest read failed, or ''. */
  error: string
}

export type RecentFile = { path: string; root: string; isEdit: boolean; at: number }

export type Message = { who: 'You' | 'Claude'; text: string; at: number }

export type RunKind = 'skill' | 'workflow' | 'agent'

export type Run = { kind: RunKind; name: string; ms: number; at: number }

export type OtherSession = { id: string; name: string; state: string; startedAt: number; at: number }

/** A saved session of this project, as the transcript folder holds it. */
export type PastSession = { id: string; title: string; at: number; size: number }

export type PlanStatus = 'pending' | 'in_progress' | 'done'

export type PlanStep = {
  title: string
  status: PlanStatus
  /** A short note: what was found, why it was skipped. */
  note?: string
}

/** The steps Claude listed for the work at hand. */
export type Plan = { goal: string | null; steps: PlanStep[] }

export type Task = {
  /** `TASK-12`, or `#3` for a checklist's third item. */
  id: string
  title: string
  status: string
  priority: string
  ordinal: number | null
  description: string
  checks: { text: string; isDone: boolean }[]
  /** From the project's root. */
  path: string
}

export type Backlog = {
  /** The folder or file it was read from, from the project's root; '' when there is none. */
  source: string
  statuses: string[]
  tasks: Task[]
  /** Files there; more than `tasks` when only the newest were read. */
  total: number
}

export type Tab = 'overview' | 'plan' | 'workspace' | 'history' | 'skills' | 'workflow' | 'agents' | 'rules'

export type View = {
  tab: Tab
  diagram: 'timeline' | 'flow' | 'sequence'
  history: 'chat' | 'runs' | 'resume'
  /** The open row of the Skills, Agents or Rules tab as `skill:id`, `agent:id` or `rule:path`; '' for none. */
  open: string
  /** Index of the open message, -1 for none. */
  message: number
  /** The open backlog task's id, or ''. */
  task: string
  /** The finished tasks are listed too. */
  isDoneShown: boolean
  /** Above the prompt the pane is a few lines; true once a tab was opened there. */
  isExpanded: boolean
  /** What the Workspace tab shows. */
  workspace: 'repos' | 'changes' | 'branches' | 'mrs'
  /** What the Skills tab shows. */
  skills: 'skills' | 'mcp'
  /** Where the branch list was opened from, to go back to. */
  back: { tab: Tab; isExpanded: boolean; isClosed?: boolean } | null
  /** The changed file whose diff is open, or ''. */
  file: string
  /** The diff has old and new side by side. */
  isSplit: boolean
  /** The page of the open diff. */
  page: number
  /** What the branch list is narrowed to. */
  filter: string
  /** How many times the view changed place: a field keeps its text for as long as its key stays. */
  visits: number
}

export type Session = {
  id: string
  cwd: string
  goal: string
  turn: number
  turnStartedAt: number
  isWorking: boolean
  hasReviewed: boolean
  /** How hard the model thinks: a level, '' when it takes none, null until known. */
  effort: string | null
}

/** One category of the context window, as /context lists it. */
export type ContextRow = {
  name: string
  tokens: number
  /** The theme's name for the colour /context draws it in. */
  color: string
  kind: 'used' | 'free' | 'buffer'
}

/** A rate-limit window: `five_hour`, `seven_day`. */
export type RateWindow = {
  kind: string
  percentUsed: number
  /** When it starts over, in milliseconds. */
  resetsAt?: number
}

/** The model, its context window by category, and what the session has used. */
export type Usage = {
  /** `Opus 4.6` */
  model: string
  totalTokens: number
  maxTokens: number
  percentage: number
  /** The count at which the conversation is compacted by itself, or null. */
  compactsAt: number | null
  rows: ContextRow[]
  /** The engine's estimate, not the bill; null where it keeps none. */
  costUsd: number | null
  rateLimits: RateWindow[]
  startedAt: number
}

declare module 'claude-code' {
  interface PluginState {
    'mission-control': {
      session: Session
      /** Null until first read. */
      usage: Usage | null
      skills: Skill[]
      skillCatalog: CatalogEntry[]
      agentCatalog: CatalogEntry[]
      /** How often each MCP tool was called, by its full name. */
      mcpUses: Record<string, number>
      /** How many times the MCP tools were listed: they are kept outside the state, and this draws them. */
      mcpReads: number
      workflows: Workflow[]
      agents: Agent[]
      rules: Rule[]
      hooks: HookEvent[]
      repos: Repo[]
      changes: Changes
      branches: Branches
      mrs: MergeRequests
      files: RecentFile[]
      chat: Message[]
      plan: Plan
      backlog: Backlog
      /** The repository the map shows, and when its files were last listed. */
      atlas: { root: string; at: number }
      runs: Run[]
      others: OtherSession[]
      /** The project's saved sessions, newest first, the running one left out. */
      resumable: PastSession[]
      view: View
      /** The time drawings count from; moves once a second while something runs. */
      now: number
    }
  }
}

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
  lastAt: number
  isInShell: boolean
  /** Inside a call that waits on others: an agent, a workflow, the person. */
  isWaiting: boolean
  errorKey: string
  errorCount: number
  /** What it waits for the person to allow, or ''. */
  permission: string
}

/** An instruction file found where Claude Code looks for one. */
export type Rule = { path: string; kind: string }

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
  reads: number
  edits: number
  isHome: boolean
  isPinned: boolean
  at: number
}

export type RecentFile = { path: string; root: string; isEdit: boolean; at: number }

export type Message = { who: 'You' | 'Claude'; text: string; at: number }

export type RunKind = 'skill' | 'workflow' | 'agent'

export type Run = { kind: RunKind; name: string; ms: number; at: number }

export type OtherSession = { id: string; name: string; state: string; startedAt: number; at: number }

export type Tab = 'overview' | 'workspace' | 'history' | 'skills' | 'workflow' | 'agents' | 'rules'

export type View = {
  tab: Tab
  diagram: 'timeline' | 'flow' | 'sequence'
  history: 'chat' | 'runs'
  /** Index of the open skill; -1 follows the running one, -2 is none. */
  skill: number
  /** Index of the open message, -1 for none. */
  message: number
}

export type Session = {
  id: string
  cwd: string
  goal: string
  turn: number
  turnStartedAt: number
  isWorking: boolean
  hasReviewed: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'mission-control': {
      session: Session
      skills: Skill[]
      workflows: Workflow[]
      agents: Agent[]
      rules: Rule[]
      hooks: HookEvent[]
      repos: Repo[]
      files: RecentFile[]
      chat: Message[]
      runs: Run[]
      others: OtherSession[]
      view: View
      /** The time drawings count from; moves once a second while something runs. */
      now: number
    }
  }
}

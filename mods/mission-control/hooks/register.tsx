import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren, RenderElement } from 'claude-code'

import type { Branches, CatalogEntry, Changes, McpServer, McpTool, MergeRequests, Message, OtherSession, Place, Repo, Rule, Run, RunKind, Tab, Task, View } from '../types'
import { addAgent, callEnded, callStarted, callText, endAgent, errorKeyOf, MAIN, newAgent, openCalls, patchAgent } from './agents'
import { changedPaths, lightsOf, named, parseTree, plotsOf, TREE } from './atlas'
import type { AtlasFile, Plot } from './atlas'
import { CHECKLISTS, compareIds, DEFAULT_STATUSES, EMPTY_BACKLOG, MAX_TASKS, parseChecklist, parseConfig, parseTask } from './backlog'
import { enterChoice, gitError, MAX_REMOTE_REFS, parseRefs, REF_FORMAT, switchArgs } from './branches'
import type { Choice } from './branches'
import { clipText, entryOf, HEAD_LENGTH, installedFolders, plain, RULE_CHARS } from './catalog'
import { countLines, isUntracked, mergeChanges, parseChanges, parseNumstat } from './changes'
import { parseDiff } from './diff'
import type { DiffRow } from './diff'
import { clip, fitting, flat, scopeOf, segsWidth } from './format'
import type { Seg, Tone } from './format'
import { backPatch, bandHead, changesPatch, filterKey, isShowing, openBranches } from './git-view'
import { toolsOf } from './mcp'
import { isMcpShown } from './mcp-view'
import { moves } from './motion'
import { firstPrompt, HEAD_BYTES, idOf } from './resume'
import { configuredHooks, EMPTY_SESSION, EMPTY_VIEW, hooksOf, isReview, promptText, rulePlaces, shortPath } from './observe'
import { parsePlan, PLAN_INPUT_SCHEMA, PLAN_TOOL_DESCRIPTION, PLAN_TOOL_NAME, summary } from './plan'
import { aliasHost, fromGithub, fromGitlab, GITHUB_QUERY, isKnown, parseRemote, placeOf } from './requests'
import type { Action, Row } from './rows'
import { addRuns, readRuns, RUNS_KEY } from './runs'
import { fillSkill, finishSkills, INPUT_SCHEMA, parseReport, reportStep, settleSkills, skillPlaces, startSkill, stepOf, TOOL_DESCRIPTION, TOOL_NAME, typedSkill } from './skills'
import { alerts, bandLine, bodyRows, contextAlert, hasNews, isLive, headRows, TABS, EXPANDED_ROWS, expandedRows, MINI_ROWS, miniRows } from './view'
import type { Model } from './view'
import { effortIn, effortSet, LEVELS, usageOf } from './usage'
import { addWorkflowAgent, applyJournal, endWorkflow, endWorkflowAgent, nameWorkflow, startWorkflow } from './workflow'
import { addFile, bringsPrograms, CONFIG_KEYS, folderOf, GIT_ENV, gitIn, newRepo, parseShortstat, parseStatus, touchesOf, upsertRepo } from './workspace'

const PANE = 'mission-control'
const REVIEW_PROMPT = 'Review {target} in this repo (git diff HEAD, plus untracked files) for bugs. Rank findings by severity, cite file:line, do not edit.'
const COMMIT_PROMPT = "Commit all uncommitted changes in this repo with a message in the repo's commit convention, then push to the upstream."
const TOOL = `mcp__mission-control__${TOOL_NAME}`
const PLAN_TOOL = `mcp__mission-control__${PLAN_TOOL_NAME}`
const OTHER = 'session:'

const session = atom({ plugin: 'mission-control', key: 'session' } as const, EMPTY_SESSION)
const usage = atom({ plugin: 'mission-control', key: 'usage' } as const, null)
const skills = atom({ plugin: 'mission-control', key: 'skills' } as const, [])
const workflows = atom({ plugin: 'mission-control', key: 'workflows' } as const, [])
const agents = atom({ plugin: 'mission-control', key: 'agents' } as const, [])
const skillCatalog = atom({ plugin: 'mission-control', key: 'skillCatalog' } as const, [] as CatalogEntry[])
const agentCatalog = atom({ plugin: 'mission-control', key: 'agentCatalog' } as const, [] as CatalogEntry[])
const mcpUses = atom({ plugin: 'mission-control', key: 'mcpUses' } as const, {} as Record<string, number>)
const mcpReads = atom({ plugin: 'mission-control', key: 'mcpReads' } as const, 0)
// The engine's own list: a server that connects or drops draws the pane again.
const servers = atom({ plugin: 'engine', key: 'servers' } as const, undefined)
const rules = atom({ plugin: 'mission-control', key: 'rules' } as const, [])
const hooks = atom({ plugin: 'mission-control', key: 'hooks' } as const, [])
const repos = atom({ plugin: 'mission-control', key: 'repos' } as const, [])
const NO_CHANGES: Changes = { root: '', files: [], note: '', diffs: 0 }
const NO_BRANCHES: Branches = { root: '', list: [], busy: '', error: '' }

const changes = atom({ plugin: 'mission-control', key: 'changes' } as const, NO_CHANGES)
const branches = atom({ plugin: 'mission-control', key: 'branches' } as const, NO_BRANCHES)
const NO_MRS: MergeRequests = { root: '', place: null, isKnown: false, list: [], at: 0, isLoading: false, error: '' }
const mrs = atom({ plugin: 'mission-control', key: 'mrs' } as const, NO_MRS)
const files = atom({ plugin: 'mission-control', key: 'files' } as const, [])
const chat = atom({ plugin: 'mission-control', key: 'chat' } as const, [])
const plan = atom({ plugin: 'mission-control', key: 'plan' } as const, { goal: null, steps: [] })
const backlog = atom({ plugin: 'mission-control', key: 'backlog' } as const, EMPTY_BACKLOG)
const atlas = atom({ plugin: 'mission-control', key: 'atlas' } as const, { root: '', at: 0 })
const runs = atom({ plugin: 'mission-control', key: 'runs' } as const, [])
const others = atom({ plugin: 'mission-control', key: 'others' } as const, [])
const resumable = atom({ plugin: 'mission-control', key: 'resumable' } as const, [])
const view = atom({ plugin: 'mission-control', key: 'view' } as const, EMPTY_VIEW)
const now = atom({ plugin: 'mission-control', key: 'now' } as const, 0)

const COLOR: Record<Tone, string | undefined> = {
  normal: undefined,
  dim: undefined,
  run: 'merged',
  ok: 'success',
  warn: 'warning',
  bad: 'error',
  info: 'suggestion',
}

// The buttons' own colours, words and all, so they read the same on any theme.
const CHIP = { on: { fill: '#ae87f1', hot: '#c4a6f7', ink: '#24252f' }, off: { fill: '#3c3e4f', hot: '#565a75', ink: '#f7f7f1' } } as const
const LIT = '#d9c4ff'

const paintOf = ({ tone, chip, fill: behind, color = COLOR[tone] }: Seg) => {
  if (chip === undefined) return { ...(color === undefined ? {} : { color }), ...(behind === undefined ? {} : { backgroundColor: behind }) }
  const { fill, ink } = chip.isOn ? CHIP.on : CHIP.off

  return chip.isEdge ? { color: fill } : { color: (tone === 'normal' ? ink : color) ?? ink, backgroundColor: fill }
}

// Under the pointer a button grows lighter. Left alone the terminal swaps its
// words and ground, which turns the half-cell edges inside out.
const hoverOf = ({ chip }: Seg, scope: string | undefined) => {
  const group = scope ?? chip?.scope
  if (group === undefined) return {}
  if (chip === undefined) return { hover: { scope: group, inverse: false, backgroundColor: 'userMessageBackground' } }
  const { hot } = chip.isOn ? CHIP.on : CHIP.off

  return { hover: { scope: group, inverse: false, ...(chip.isEdge ? { color: hot } : { backgroundColor: hot }) } }
}

const numberOr = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback)

// An MCP call carries its arguments in `input`, or beside the call's own keys.
const argumentsOf = (e: object): unknown => ('input' in e && typeof e.input === 'object' && e.input !== null ? e.input : e)

// Watching must never cost the session anything: a failure here is dropped.
const quietly = async (work: () => Promise<unknown>) => {
  try {
    await work()
  } catch {
    // The pane misses one update.
  }
}

// Set from the options as the module registers.
const config = { showBand: true, motion: true, reviewLines: 300, contextPercent: 80, gitlabApiUrl: '', prompts: { review: '', commit: '' }, limits: { stalledMs: 120000, stalledShellMs: 600000, retryCount: 3 } }

// Bookkeeping a reload may lose: the state above is what is drawn.
const calls = new Map<string, { agentId: string; tool: string }>()
const asks = new Map<string, string>()
const folders = new Map<string, string>()
const stale = new Set<string>()
const trees = new Map<string, { head: string; files: AtlasFile[] }>()
const measuredAt = new Map<string, number>()
let isInline = false
let drawn: { key: string; plots: Plot[] } = { key: '', plots: [] }
const offsets = new Map<string, number>()
const noted = new Set<string>()
const outputAt = new Map<string, number>()
const taskFiles = new Map<string, { mtimeMs: number; task: Task | null }>()
let isBacklogStale = false
// Counting the window costs a little, so it is read at most this often mid-turn.
const USAGE_MS = 10000
let isUsageStale = true
let usageAt = -Infinity
let modelSeen = ''
let isTicking = false
// The open file's diff, read once: too much to pass through the state at each drawing.
let diff: { path: string; rows: DiffRow[] } = { path: '', rows: [] }
let isChangesStale = true
// Hundreds of tools with their words, listed only while the MCP list is on show.
let mcpTools: McpTool[] | null = null
let areToolsStale = true
let mrsAt = -Infinity
let beatAt = 0
let gitAt = 0

const mapped = async ($: EngineInterface) => {
  const { root } = await read($, atlas)

  return { root, files: trees.get(root)?.files.length ?? 0 }
}

const model = async ($: EngineInterface): Promise<Model> => ({
  // A session begun under an older version stored fewer fields.
  session: { ...EMPTY_SESSION, ...(await read($, session)) },
  usage: await read($, usage),
  skills: await read($, skills),
  workflows: await read($, workflows),
  skillCatalog: await read($, skillCatalog),
  agentCatalog: await read($, agentCatalog),
  servers: await read($, servers).then((list): readonly McpServer[] => list ?? [], () => []),
  // Reading the count is what draws the list again once it was read.
  mcpTools: (await read($, mcpReads)) > 0 ? mcpTools : null,
  mcpUses: await read($, mcpUses),
  agents: await read($, agents),
  rules: await read($, rules),
  hooks: await read($, hooks),
  repos: await read($, repos),
  changes: await read($, changes),
  diff,
  branches: await read($, branches),
  mrs: await read($, mrs),
  files: await read($, files),
  chat: await read($, chat),
  plan: await read($, plan),
  backlog: await read($, backlog),
  atlas: await mapped($),
  runs: await read($, runs),
  others: await read($, others),
  resumable: await read($, resumable),
  view: { ...EMPTY_VIEW, ...(await read($, view)) },
  now: await read($, now),
  limits: config.limits,
  reviewLines: config.reviewLines,
  contextPercent: config.contextPercent,
  prompts: config.prompts,
})

const openOf = (agentId: string) => openCalls([...calls.values()].filter(one => one.agentId === agentId).map(one => one.tool))

// ------------------------------------------------------------- runs

const record = async ($: EngineInterface, added: readonly Run[]) => {
  if (added.length === 0) return
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const stored = await $.store.get(RUNS_KEY, { isVersioned: true })
    const next = addRuns(readRuns(stored.value), added)
    const { isSet } = await $.store.set(RUNS_KEY, next, { ifVersion: stored.version })
    if (isSet) {
      await update($, runs, () => next)

      return
    }
  }
}

const runOf = (kind: RunKind, name: string, startedAt: number, at: number): Run => ({ kind, name: clip(flat(name), 60), ms: Math.max(0, at - startedAt), at })

// ------------------------------------------------------------- repos

const addRepo = async ($: EngineInterface, folder: string, patch: (repo: Repo) => Repo, isKept: boolean) => {
  const at = await $.clock.now()
  let root = folders.get(folder)
  if (root === undefined || !(await read($, repos)).some(one => one.root === root)) {
    const found = await $.process
      .run([...gitIn(folder), 'rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir'], { timeoutMs: 5000, env: GIT_ENV })
      .catch(() => null)
    const [top = '', common = ''] = found?.exitCode === 0 ? found.stdout.trim().split('\n') : []
    if (top === '' && !isKept) {
      folders.set(folder, '')

      return ''
    }
    root = top || folder
    folders.set(folder, root)
    stale.add(root)
    await update($, repos, list => upsertRepo(list, newRepo(root ?? folder, common, at), patch))

    return root
  }
  if (root !== '') await update($, repos, list => list.map(one => (one.root === root ? patch({ ...one, at }) : one)))

  return root
}

// The map follows the work: the repository edited last, else read last, else home.
const chart = async ($: EngineInterface) => {
  const list = await read($, repos)
  const last = (await read($, files)).find(one => one.isEdit) ?? (await read($, files))[0]
  const root = list.find(one => one.root === last?.root)?.root ?? list.find(one => one.isHome)?.root
  if (root === undefined) return
  const head = await $.process.run([...gitIn(root), 'rev-parse', '--verify', '-q', 'HEAD'], { timeoutMs: 5000, env: GIT_ENV }).catch(() => null)
  const id = head?.exitCode === 0 ? head.stdout.trim() : ''
  if (id !== '' && trees.get(root)?.head !== id) {
    const tree = await $.process.run([...gitIn(root), ...TREE], { timeoutMs: 10000, env: GIT_ENV }).catch(() => null)
    trees.set(root, { head: id, files: tree?.exitCode === 0 ? parseTree(tree.stdout) : [] })
  }
  const at = await $.clock.now()
  await update($, atlas, () => ({ root, at }))
}

// What a shell command changed names no file: the clock on the changed ones tells.
const findEdits = async ($: EngineInterface, root: string, stdout: string) => {
  const since = measuredAt.get(root)
  measuredAt.set(root, await $.clock.now())
  if (since === undefined) return
  for (const path of changedPaths(stdout).slice(0, 60)) {
    const full = `${root}/${path}`
    const stat = await $.fs.stat(full).catch(() => null)
    if (stat === null || stat.kind !== 'file' || stat.mtimeMs <= since) continue
    if ((await read($, files)).some(one => one.path === full && one.isEdit && one.at >= stat.mtimeMs - 1000)) continue
    await update($, files, list => addFile(list, { path: full, root, isEdit: true, at: Math.round(stat.mtimeMs) }))
  }
}

// The plots of the repository on the map, with files the last commit lacks.
const plotsFor = (root: string, touched: readonly string[], columns: number, rows: number) => {
  const known = trees.get(root)?.files ?? []
  const names = new Set(known.map(one => one.path))
  const fresh = touched.filter(one => !names.has(one)).sort()
  const key = [root, trees.get(root)?.head, columns, rows, ...fresh].join('\n')
  if (drawn.key !== key) drawn = { key, plots: plotsOf([...known, ...fresh.map(path => ({ path, size: 2000 }))], columns, rows) }

  return drawn.plots
}

const measure = async ($: EngineInterface) => {
  for (const root of [...stale]) {
    stale.delete(root)
    const git = gitIn(root)
    const known = (await read($, repos)).find(one => one.root === root)
    if (known === undefined) continue
    // Comparing files is for the repositories the person chose: the session's own
    // and the pinned ones. One a tool call merely touched shows its branch.
    const keys = known.isHome || known.isPinned ? await $.process.run([...git, ...CONFIG_KEYS], { timeoutMs: 5000, env: GIT_ENV }).catch(() => null) : null
    if (bringsPrograms(keys?.exitCode, keys?.stdout ?? '')) {
      const head = await $.process.run([...git, 'symbolic-ref', '--short', 'HEAD'], { timeoutMs: 5000, env: GIT_ENV }).catch(() => null)
      const branch = head?.exitCode === 0 ? head.stdout.trim() : ''
      await update($, repos, list => list.map(one => (one.root === root ? { ...one, branch, added: 0, removed: 0, files: -1 } : one)))
      continue
    }
    const status = await $.process
      .run([...git, 'status', '--porcelain=v2', '--branch', '--ignore-submodules=all'], { timeoutMs: 10000, env: GIT_ENV })
      .catch(() => null)
    if (status?.exitCode !== 0) continue
    await quietly(() => findEdits($, root, status.stdout))
    const diff = await $.process.run([...git, 'diff', 'HEAD', '--shortstat', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all'], { timeoutMs: 10000, env: GIT_ENV }).catch(() => null)
    const found = { ...parseStatus(status.stdout), ...parseShortstat(diff?.exitCode === 0 ? diff.stdout : '') }
    await update($, repos, list => list.map(one => (one.root === root ? { ...one, ...found } : one)))
    if (known.isHome) isChangesStale = true
  }
}

// ------------------------------------------------------------- changes and branches

const homeRepo = async ($: EngineInterface) => (await read($, repos)).find(one => one.isHome)

const freshLines = async ($: EngineInterface, path: string) => {
  const stat = await $.fs.stat(path).catch(() => null)
  if (stat === null || stat.kind !== 'file' || stat.size > 1024 * 1024) return 0

  return countLines(await $.fs.read(path).catch(() => ''))
}

// Asked before every git command that compares contents: those run the filters a repository names.
const isUnsafe = async ($: EngineInterface, root: string) => {
  const keys = await $.process.run([...gitIn(root), ...CONFIG_KEYS], { timeoutMs: 5000, env: GIT_ENV }).catch(() => null)

  return bringsPrograms(keys?.exitCode, keys?.stdout ?? '')
}

const refuseChanges = async ($: EngineInterface, root: string) => {
  diff = { path: '', rows: [] }
  await update($, changes, () => ({ ...NO_CHANGES, root, note: 'Repo này tự khai báo filter trong .git/config, nên mod không chạy git diff ở đây.' }))
}

const readDiff = async ($: EngineInterface) => {
  const { file: path } = { ...EMPTY_VIEW, ...(await read($, view)) }
  const { root, files: list } = await read($, changes)
  const file = list.find(one => one.path === path)
  if (file === undefined) {
    diff = { path: '', rows: [] }
  } else if (await isUnsafe($, root)) {
    await refuseChanges($, root)

    return
  } else {
    const how = ['--no-color', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all']
    const what = isUntracked(file.status) ? ['--no-index', ...how, '--', '/dev/null', path] : [...how, 'HEAD', '--', path]
    const found = await $.process.run([...gitIn(root), '--literal-pathspecs', 'diff', ...what], { timeoutMs: 10000, env: GIT_ENV }).catch(() => null)
    diff = { path, rows: parseDiff((found?.stdout ?? '').slice(0, 1024 * 1024)) }
  }
  await update($, changes, one => ({ ...one, diffs: one.diffs + 1 }))
}

const readChanges = async ($: EngineInterface) => {
  const home = await homeRepo($)
  if (home === undefined || home.branch === '') return
  const { root } = home
  const git = [...gitIn(root), '--literal-pathspecs']
  if (await isUnsafe($, root)) {
    await refuseChanges($, root)

    return
  }
  const [status, stats] = await Promise.all([
    $.process.run([...git, 'status', '--porcelain=v1', '-z', '-uall', '--ignore-submodules=all'], { timeoutMs: 10000, env: GIT_ENV }).catch(() => null),
    $.process.run([...git, 'diff', '--numstat', '-z', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', 'HEAD'], { timeoutMs: 10000, env: GIT_ENV }).catch(() => null),
  ])
  if (status?.exitCode !== 0) {
    await update($, changes, () => ({ ...NO_CHANGES, root, note: `git status không chạy được: ${gitError(status?.stderr ?? '')}` }))

    return
  }
  const entries = parseChanges(status.stdout)
  const fresh = await Promise.all(entries.filter(one => isUntracked(one.status)).slice(0, 50).map(async one => [one.path, await freshLines($, `${root}/${one.path}`)] as const))
  await update($, changes, one => ({ ...one, root, note: '', files: mergeChanges(entries, parseNumstat(stats?.stdout ?? ''), new Map(fresh)).slice(0, 500) }))
  await readDiff($)
}

const readBranches = async ($: EngineInterface) => {
  const home = await homeRepo($)
  if (home === undefined || home.branch === '') return
  const git = [...gitIn(home.root), 'for-each-ref', '--sort=-committerdate', REF_FORMAT]
  const [locals, remotes] = await Promise.all([
    $.process.run([...git, 'refs/heads'], { timeoutMs: 10000, env: GIT_ENV }).catch(() => null),
    $.process.run([...git, `--count=${MAX_REMOTE_REFS}`, 'refs/remotes'], { timeoutMs: 10000, env: GIT_ENV }).catch(() => null),
  ])
  await update($, branches, one => ({ ...one, root: home.root, list: parseRefs(`${locals?.stdout ?? ''}\n${remotes?.stdout ?? ''}`) }))
}

// What the person asked for by a press runs as they would run it, hooks and all.
// Resolves to whether git did it; what it refused stands in the list.
const runGit = async ($: EngineInterface, busy: 'switch' | 'fetch' | 'pull', args: string[], timeoutMs: number) => {
  const root = (await homeRepo($))?.root
  if (root === undefined || (await read($, branches)).busy !== '') return false
  await update($, branches, one => ({ ...one, busy, error: '' }))
  const done = await $.process.run(['git', '-C', root, ...args], { timeoutMs, env: { GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' } }).catch((reason: unknown) => String(reason))
  const error = typeof done === 'string' ? done : done.exitCode === 0 ? '' : gitError(done.stderr, done.stdout)
  await update($, branches, (one): Branches => ({ ...one, busy: '', error }))
  stale.add(root)
  gitAt = 0

  return error === ''
}

const switchTo = async ($: EngineInterface, choice: Choice) => {
  const home = await homeRepo($)
  if (home === undefined) return
  const isCurrent = !choice.isNew && choice.remote === null && choice.name === home.branch
  if (!isCurrent) {
    if (!(await runGit($, 'switch', switchArgs(choice), 30000))) return
    await update($, repos, list => list.map(one => (one.root === home.root ? { ...one, branch: choice.name, ahead: 0, behind: 0 } : one)))
    $.ui.toast(choice.isNew ? `Đã tạo và chuyển sang ${choice.name}` : `Đã chuyển sang ${choice.name}`)
  }
  const shown = { ...EMPTY_VIEW, ...(await read($, view)) }
  const { back } = shown
  if (back?.isClosed === true) {
    // Opened for this alone, the pane goes, and the keys go back to the prompt.
    await $.ui.close({ id: PANE })
    await update($, view, one => ({ ...one, ...backPatch(shown), isExpanded: back.isExpanded, filter: '', visits: one.visits + 1 }))

    return
  }
  await act($, { kind: 'view', patch: { ...backPatch(shown), ...(isInline && back !== null ? { isExpanded: back.isExpanded } : {}) } })
}

// Enter in the field that narrows the list.
const pick = async ($: EngineInterface, value: string) => {
  const choice = enterChoice((await read($, branches)).list, value)
  if (choice !== null) await switchTo($, choice)
}

const remoteGit = async ($: EngineInterface, verb: 'fetch' | 'pull') => {
  const isDone = await runGit($, verb, verb === 'pull' ? ['pull', '--ff-only'] : ['fetch', '--prune'], 120000)
  const { error } = await read($, branches)
  if (isDone) $.ui.toast(verb === 'pull' ? 'Đã pull.' : 'Đã fetch.')
  // The list says it in place; away from it nothing else would.
  else if (error !== '' && !(isShowing({ ...EMPTY_VIEW, ...(await read($, view)) }, 'branches') && (await isShown($)))) $.ui.toast(`${verb} lỗi: ${error}`, { timeoutMs: 8000 })
  await readBranches($)

  return isDone ? '' : error
}

// ------------------------------------------------------------- merge requests

// Presses closer together than this ask once.
const MRS_REST_MS = 5000
const TRUSTED = 'trusted-hosts'

const gitlabApi = async ($: EngineInterface) => (config.gitlabApiUrl || (await $.env.get('GITLAB_API_URL')) || '').replace(/\/+$/, '')

const trustedHosts = async ($: EngineInterface) => {
  const known = await $.store.get(TRUSTED).catch(() => null)

  return Array.isArray(known) ? known.filter((one): one is string => typeof one === 'string') : []
}

// Which site the repository is on, from its remote: read from this machine alone.
const readPlace = async ($: EngineInterface) => {
  const home = await homeRepo($)
  if (home === undefined || home.branch === '') return
  const { root } = home
  const run = async (args: string[]) => (await $.process.run([...gitIn(root), ...args], { timeoutMs: 5000, env: GIT_ENV }).catch(() => null))?.stdout.trim() ?? ''
  const first = (await run(['remote'])).split('\n').filter(Boolean)
  const name = first.includes('origin') ? 'origin' : first[0]
  let remote = name === undefined || name.startsWith('-') ? null : parseRemote(await run(['remote', 'get-url', name]))
  if (remote?.isSsh === true) {
    const alias = aliasHost((await $.process.run(['ssh', '-G', remote.host], { timeoutMs: 5000 }).catch(() => null))?.stdout ?? '')
    remote = parseRemote(`git@${alias || remote.host}:${remote.path}`)
  }
  const api = await gitlabApi($)
  const place = remote === null ? null : placeOf(remote, api)
  const isAllowed = place !== null && isKnown(place, api, await trustedHosts($))
  await update($, mrs, one => {
    const isSame = one.root === root && one.place?.api === place?.api && one.place?.path === place?.path

    return { ...(isSame ? one : NO_MRS), root, place, isKnown: isAllowed }
  })
}

const askGithub = async ($: EngineInterface, { host, path }: Place) => {
  const [owner = '', name = ''] = path.split('/')
  const found = await $.process
    .run(['gh', 'api', 'graphql', '--hostname', host, '-f', `query=${GITHUB_QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`], { timeoutMs: 20000, env: { GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' } })
    .catch(() => null)
  if (found === null) throw new Error('Cần lệnh gh: cài bằng brew install gh, rồi chạy gh auth login.')
  if (found.exitCode !== 0) throw new Error(found.stderr.trim().split('\n')[0] || `gh dừng với mã ${found.exitCode}.`)

  return fromGithub(JSON.parse(found.stdout))
}

const askGitlab = async ($: EngineInterface, { api, path }: Place) => {
  const token = (await $.env.get('GITLAB_PERSONAL_ACCESS_TOKEN')) || (await $.env.get('GITLAB_TOKEN')) || ''
  if (token === '') throw new Error('Chưa có token: đặt biến môi trường GITLAB_PERSONAL_ACCESS_TOKEN (scope read_api).')
  // A redirect would carry the token to wherever it points.
  const get = async (route: string): Promise<unknown> => {
    const found = await $.http.fetch(`${api}${route}`, { headers: { 'PRIVATE-TOKEN': token }, timeoutMs: 15000, redirect: 'manual' })
    if (!found.ok) throw new Error(`GitLab trả về ${found.status} cho ${route.split('?')[0] ?? route}.`)

    return JSON.parse(found.text)
  }
  const [me, list] = await Promise.all([get('/user'), get(`/projects/${encodeURIComponent(path)}/merge_requests?state=opened&order_by=updated_at&per_page=50`)])

  return fromGitlab(list, Number((me as { id?: number }).id))
}

// Called by a press of the person's and by nothing else: no timer, no opening of a view.
const readMrs = async ($: EngineInterface) => {
  await readPlace($)
  const { place, isKnown: isAllowed, isLoading } = await read($, mrs)
  const startedAt = await $.clock.now()
  if (place === null || !isAllowed || isLoading) return
  if (startedAt - mrsAt < MRS_REST_MS) {
    $.ui.toast('Vừa đọc xong, đợi vài giây rồi bấm lại.')

    return
  }
  mrsAt = startedAt
  await update($, mrs, one => ({ ...one, isLoading: true }))
  try {
    const list = await (place.kind === 'github' ? askGithub($, place) : askGitlab($, place))
    const at = await $.clock.now()
    await update($, mrs, one => ({ ...one, list, at, isLoading: false, error: '' }))
  } catch (reason) {
    const error = reason instanceof Error ? reason.message : String(reason)
    await update($, mrs, one => ({ ...one, isLoading: false, error }))
  }
}

const trustPlace = async ($: EngineInterface) => {
  const { place } = await read($, mrs)
  if (place === null) return
  const known = await trustedHosts($)
  await $.store.set(TRUSTED, [...known.filter(one => one !== place.api), place.api].slice(-50))
  await readPlace($)
}

// ------------------------------------------------------------- workflows

// The run's files are written by the engine, in a form it does not document:
// without them the phases stay as guessed.
const follow = async ($: EngineInterface, at: number) => {
  for (const run of await read($, workflows)) {
    if (run.status !== 'running' || run.dir === '') continue
    const from = offsets.get(run.callId) ?? 0
    const text = await $.fs.read(`${run.dir}/journal.jsonl`, { offset: from, length: 4 * 1024 * 1024 }).catch(() => '')
    const whole = text.slice(0, text.lastIndexOf('\n') + 1)
    if (whole !== '') {
      await update($, workflows, list => list.map(one => (one.callId === run.callId ? applyJournal(one, whole, at) : one)))
      offsets.set(run.callId, from + new TextEncoder().encode(whole).length)
    }
    const end = `${run.dir.split('/').slice(0, -3).join('/')}/workflows/${run.id}.json`
    if (!(await $.fs.exists(end).catch(() => false))) continue
    const status = /"status"\s*:\s*"(\w+)"/.exec((await $.fs.read(end).catch(() => '')).replace(/"(script|result)"\s*:\s*"(?:\\.|[^"\\])*"/g, ''))?.[1]
    if (status === 'running') continue
    const isOver = status === undefined || status === 'completed'
    await update($, workflows, list => list.map(one => (one.callId === run.callId ? endWorkflow(one, isOver ? 'done' : 'failed', at) : one)))
    if (isOver) await record($, [runOf('workflow', run.name, run.startedAt, at)])
  }
}

// ------------------------------------------------------------- model and usage

const readUsage = async ($: EngineInterface) => {
  const [found, name] = await Promise.all([$.session.usage({ breakdown: 'summary' }), $.session.model()])
  await update($, usage, () => usageOf(found, name))
}

// The level the settings ask for, until a request says which one it carries.
const readEffort = async ($: EngineInterface) => {
  const forced = await $.env.get('CLAUDE_CODE_EFFORT_LEVEL')
  const effort = forced !== undefined && LEVELS.includes(forced) ? forced : effortIn(await $.settings.read(), await $.session.model())
  await update($, session, one => ({ ...one, effort }))
}

// What /effort answered, as the transcript has it. A level for this session only is
// nowhere else; a picker closed with no choice changes nothing.
const readAnswer = async ($: EngineInterface) => {
  const answer = (await $.session.messages()).at(-1)?.text ?? ''
  if (!answer.startsWith('<local-command-stdout>') || answer.includes('Cancelled')) return
  const effort = effortSet(answer)
  if (effort === null) await readEffort($)
  else await update($, session, one => ({ ...one, effort }))
}

// The model may be changed between turns, by /model or a setting.
const watchUsage = async ($: EngineInterface, at: number) => {
  const name = await $.session.model()
  if (name !== modelSeen) {
    // Each model has a level of its own.
    if (modelSeen !== '') await readEffort($)
    modelSeen = name
    isUsageStale = true
    usageAt = -Infinity
  }
  if (!isUsageStale || at - usageAt < USAGE_MS) return
  isUsageStale = false
  usageAt = at
  await readUsage($)
  const full = contextAlert(await model($))
  if (full === null) noted.delete('context')
  else if (!noted.has('context')) {
    noted.add('context')
    $.ui.toast(`Context · ${full.text}`, { timeoutMs: 8000 })
  }
}

// ------------------------------------------------------------- the clock

const beat = async ($: EngineInterface, at: number) => {
  const state = await model($)
  const waiting = alerts(state).find(one => one.kind === 'Permission')
  const mine: OtherSession = {
    id: state.session.id,
    name: state.repos.find(one => one.isHome)?.name ?? 'session',
    state: waiting !== undefined ? 'Waiting: permission' : state.session.isWorking ? 'Working' : 'Idle',
    startedAt: state.session.turnStartedAt,
    at,
  }
  if (mine.id !== '') await $.store.set(OTHER + mine.id, mine)
  const found: OtherSession[] = []
  for (const key of await $.store.keys()) {
    if (!key.startsWith(OTHER) || key === OTHER + mine.id) continue
    const one = (await $.store.get(key)) as OtherSession | undefined
    if (typeof one?.at !== 'number') continue
    if (at - one.at > 24 * 3600 * 1000) await $.store.delete(key)
    else if (at - one.at < 100 * 1000) found.push(one)
  }
  await update($, others, () => found)
}

// What is known of the session before its first turn. `/clear` and `/resume` put
// another session, with nothing kept yet, under a mod that already started.
const load = async ($: EngineInterface) => {
  await quietly(async () => {
    const [id, cwd] = [await $.session.id(), await $.session.cwd()]
    await update($, session, one => ({ ...one, id, cwd }))
    await update($, now, () => Date.now())
    await addRepo($, cwd, one => ({ ...one, isHome: true }), true)
  })
  await quietly(async () => {
    const found = configuredHooks(await $.settings.read())
    await update($, hooks, () => hooksOf(found))
  })
  await quietly(async () => {
    if (((await read($, session)).effort ?? null) === null) await readEffort($)
  })
  await quietly(() => findRules($))
  await quietly(() => readBacklog($))
  await quietly(async () => {
    // The transcripts of this project sit in one folder, one file per session.
    const { transcriptPath } = await $.session.info()
    const folder = transcriptPath.slice(0, transcriptPath.lastIndexOf('/'))
    const current = `${(await read($, session)).id}.jsonl`
    const entries = (await $.fs.list(folder))
      .filter(one => one.kind === 'file' && one.name.endsWith('.jsonl') && one.name !== current)
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .slice(0, 8)
    const found = await Promise.all(
      entries.map(async one => ({
        id: idOf(one.name),
        // One unreadable transcript keeps its row, without a title.
        title: await $.fs.read(`${folder}/${one.name}`, { offset: 0, length: HEAD_BYTES }).then(firstPrompt, () => ''),
        at: one.mtimeMs,
        size: one.size,
      })),
    )
    await update($, resumable, () => found)
  })
  await quietly(async () => {
    const stored = readRuns(await $.store.get(RUNS_KEY))
    await update($, runs, () => stored)
  })
  await quietly(async () => {
    if ((await read($, chat)).length > 0) return
    const past = (await $.session.messages()).flatMap((one): Message[] => {
      const text = one.role === 'user' ? promptText(one.text) : one.text.trim()

      return text === '' || text === '/clear' ? [] : [{ who: one.role === 'user' ? 'You' : 'Claude', text: text.slice(0, 4000), at: 0 }]
    })
    await update($, chat, list => (list.length > 0 ? list : past.slice(-100)))
  })
  // Hundreds of files: last, so nothing else waits for them.
  await quietly(() => readCatalog($, 'skill'))
  await quietly(() => readCatalog($, 'agent'))
}

const tick = async ($: EngineInterface) => {
  if (isTicking) return
  isTicking = true
  try {
    const at = await $.clock.now()
    for (const [id, seen] of outputAt) {
      await update($, agents, list => patchAgent(list, id, one => (one.lastAt < seen ? { ...one, lastAt: seen } : one)))
    }
    outputAt.clear()
    if ((await read($, session)).id !== (await $.session.id())) {
      for (const one of [calls, asks, offsets, noted, folders]) one.clear()
      beatAt = 0
      gitAt = 0
      usageAt = -Infinity
      isUsageStale = true
      await load($)
    }
    const before = await model($)
    const isLive = before.session.isWorking || hasNews(before)
    if (isLive) await update($, now, () => at)
    if (before.workflows.some(one => one.status === 'running')) await quietly(() => follow($, at))
    if (stale.size > 0 && at - gitAt >= 3000) {
      gitAt = at
      await quietly(() => measure($))
      await quietly(() => chart($))
    }
    await quietly(() => watchUsage($, at))
    if (isChangesStale && isShowing(before.view, 'changes')) {
      isChangesStale = false
      await quietly(() => readChanges($))
    }
    if (areToolsStale && isMcpShown(before.view)) await quietly(() => readTools($))
    // Only which site it is, from the remote: the site itself is asked when the person presses.
    if (before.view.tab === 'workspace' && before.mrs.root !== before.repos.find(one => one.isHome)?.root) await quietly(() => readPlace($))
    if (isBacklogStale) {
      isBacklogStale = false
      await quietly(() => readBacklog($))
    }
    if (at - beatAt >= 30000) {
      beatAt = at
      // At rest the session's time still moves, twice a minute.
      await update($, now, () => at)
      await quietly(() => beat($, at))
      // Files change outside this session too.
      const home = before.repos.find(one => one.isHome)
      if (home !== undefined && isShowing(before.view, 'changes') && (await isShown($))) stale.add(home.root)
    }
    if (!isLive) return
    for (const alert of alerts({ ...before, now: at })) {
      if (noted.has(alert.key)) continue
      noted.add(alert.key)
      // The engine asks the main conversation's permissions on screen already.
      if (alert.kind !== 'Permission' || alert.agentId !== MAIN) $.ui.toast(`${alert.kind} · ${alert.text}`, { timeoutMs: 8000 })
    }
  } finally {
    isTicking = false
  }
}

const say = async ($: EngineInterface, who: Message['who'], text: string) => {
  if (text.trim() === '') return
  const at = await $.clock.now()
  await update($, chat, list => [...list, { who, text: text.trim().slice(0, 4000), at }].slice(-200))
}

const settled = async ($: EngineInterface, call: { agentId: string; callId: string; tool: string; input: Record<string, unknown> }, error: string) => {
  const id = call.agentId
  const at = await $.clock.now()
  calls.delete(call.callId)
  const isAsk = asks.get(id) === call.callId
  if (isAsk) asks.delete(id)
  await update($, agents, list =>
    patchAgent(list, id, one => ({ ...callEnded(one, error, openOf(id), at), permission: isAsk ? '' : one.permission })),
  )
  if (error !== '') return
  for (const touch of touchesOf(call.tool, call.input)) {
    const root = await addRepo(
      $,
      folderOf(touch),
      one => ({ ...one, reads: one.reads + (touch.isFile && !touch.isEdit ? 1 : 0), edits: one.edits + (touch.isEdit ? 1 : 0) }),
      false,
    )
    if (touch.isFile) await update($, files, list => addFile(list, { path: touch.path, root, isEdit: touch.isEdit, at }))
    if (touch.isEdit && root !== '') stale.add(root)
  }
  if (['Bash', 'Edit', 'Write', 'MultiEdit'].includes(call.tool)) isBacklogStale = true
  if (call.tool === 'Bash') for (const one of await read($, repos)) if (one.isHome || one.edits > 0) stale.add(one.root)
}

const readTasks = async ($: EngineInterface, folder: string, shown: string) => {
  const entries = (await $.fs.list(folder).catch(() => [])).filter(one => one.kind === 'file' && !one.isLink && one.name.endsWith('.md') && one.size <= 256 * 1024)
  const newest = entries.sort((a, b) => compareIds(b.name, a.name)).slice(0, MAX_TASKS)
  const found: Task[] = []
  for (let at = 0; at < newest.length; at += 20) {
    const some = await Promise.all(
      newest.slice(at, at + 20).map(async one => {
        const path = `${folder}/${one.name}`
        const known = taskFiles.get(path)
        if (known !== undefined && known.mtimeMs === one.mtimeMs) return known.task
        const task = parseTask(`${shown}/${one.name}`, await $.fs.read(path).catch(() => ''))
        taskFiles.set(path, { mtimeMs: one.mtimeMs, task })

        return task
      }),
    )
    found.push(...some.filter(one => one !== null))
  }

  return { tasks: found, total: entries.length }
}

// A file or folder that truly lies in the project: a link may lead out of it.
const isInside = async ($: EngineInterface, root: string, path: string, kind: 'file' | 'dir', maxSize = Infinity) => {
  const [top, one] = await Promise.all([root, path].map(each => $.fs.stat(each, { resolve: true }).catch(() => null)))
  if (top?.realPath === undefined || one?.realPath === undefined) return false

  return one.kind === kind && one.size <= maxSize && one.realPath.startsWith(`${top.realPath.replace(/\/$/, '')}/`)
}

const readBacklog = async ($: EngineInterface) => {
  const root = (await read($, repos)).find(one => one.isHome)?.root ?? (await read($, session)).cwd
  if (root === '') return
  const settings = async (path: string) => ((await isInside($, root, path, 'file', 64 * 1024)) ? parseConfig(await $.fs.read(path).catch(() => '')) : null)
  const top = await settings(`${root}/backlog.config.yml`)
  for (const folder of [top?.folder ?? '', 'backlog', '.backlog']) {
    if (folder === '' || !(await isInside($, root, `${root}/${folder}/tasks`, 'dir'))) continue
    const config = top ?? (await settings(`${root}/${folder}/config.yml`))
    const source = `${folder}/tasks`
    const found = await readTasks($, `${root}/${source}`, source)
    await update($, backlog, () => ({ source, statuses: config?.statuses ?? DEFAULT_STATUSES, ...found }))

    return
  }
  const names = (await $.fs.list(root).catch(() => [])).filter(one => one.kind === 'file' && !one.isLink && one.size <= 1024 * 1024).map(one => one.name)
  const file = CHECKLISTS.find(one => names.includes(one))
  const tasks = file === undefined ? [] : parseChecklist(file, await $.fs.read(`${root}/${file}`).catch(() => ''))
  await update($, backlog, () => (file === undefined || tasks.length === 0 ? EMPTY_BACKLOG : { source: file, statuses: DEFAULT_STATUSES, tasks, total: tasks.length }))
}

// The start of a regular file, links followed, or null. One under the project must
// truly lie in it: a repository's link may lead anywhere.
const readHead = async ($: EngineInterface, project: string, path: string) => {
  const isOk = project !== '' && path.startsWith(`${project}/`)
    ? await isInside($, project, path, 'file')
    : await $.fs.stat(path).then(one => one.kind === 'file', () => false)

  return isOk ? $.fs.read(path, { offset: 0, length: HEAD_LENGTH }).then(plain, () => null) : null
}

const findRules = async ($: EngineInterface) => {
  const { cwd } = await read($, session)
  const home = (await $.env.get('HOME')) ?? ''
  const root = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? ''
  const list = await $.fs.list(`${cwd}/.claude/rules`).catch(() => [])
  const places = [
    ...rulePlaces(cwd, home, root),
    ...list.filter(one => one.name.endsWith('.md')).map(one => ({ path: `${cwd}/.claude/rules/${one.name}`, kind: 'Rule' })),
  ]
  const found: Rule[] = []
  for (const one of places) {
    const body = await readHead($, cwd, one.path)
    if (body !== null) found.push({ path: shortPath(one.path, cwd, home), kind: one.kind, body: clipText(body, RULE_CHARS) })
  }
  await update($, rules, () => found)
}

// The skills and commands, or the agents, a folder holds. A link is listed as
// neither file nor folder; reading it later tells.
const catalogFiles = async ($: EngineInterface, folder: string, kind: 'skill' | 'agent') => {
  const list = async (name: string) => (await $.fs.list(`${folder}/${name}`).catch(() => [])).filter(one => !/\p{C}/u.test(one.name))
  const notes = async (name: string) =>
    (await list(name))
      .filter(one => (one.kind === 'file' || one.isLink) && one.name.endsWith('.md'))
      .map(one => ({ name: one.name.slice(0, -3), path: `${folder}/${name}/${one.name}` }))
  if (kind === 'agent') return notes('agents')
  const skills = (await list('skills')).filter(one => one.kind === 'dir' || one.isLink)

  return [...skills.map(one => ({ name: one.name, path: `${folder}/skills/${one.name}/SKILL.md` })), ...(await notes('commands'))]
}

// What the person can use, read from disk: their own first, then each plugin that is on.
const readCatalog = async ($: EngineInterface, kind: 'skill' | 'agent') => {
  const { cwd } = await read($, session)
  const home = (await $.env.get('HOME')) ?? ''
  const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${home}/.claude`
  const installed: unknown = await $.fs
    .read(`${config}/plugins/installed_plugins.json`)
    .then(text => JSON.parse(text) as unknown)
    .catch(() => null)
  const settings: unknown = await $.settings.read().catch(() => null)
  const enabled = (settings as { enabledPlugins?: unknown } | null)?.enabledPlugins
  const own = [...new Set([`${cwd}/.claude`, config, `${home}/.claude`])].filter(one => one.startsWith('/'))
  const folders = [...own.map(path => ({ set: '', path })), ...installedFolders(installed, enabled)]
  const found = new Map<string, CatalogEntry>()
  for (const { set, path } of folders) {
    const entries = await Promise.all(
      (await catalogFiles($, path, kind)).map(async file => {
        const text = await readHead($, cwd, file.path)

        return text === null ? null : entryOf(text, file.name, set, shortPath(file.path, cwd, home), kind)
      }),
    )
    for (const one of entries) if (one !== null && !found.has(one.id)) found.set(one.id, one)
  }
  const sorted = [...found.values()].sort((a, b) => a.set.localeCompare(b.set) || a.name.localeCompare(b.name))
  // The engine reads the source to list what a module writes: each atom is named at its call.
  if (kind === 'skill') await update($, skillCatalog, () => sorted)
  else await update($, agentCatalog, () => sorted)
}

const readTools = async ($: EngineInterface) => {
  areToolsStale = false
  mcpTools = toolsOf(await $.tool.list())
  await update($, mcpReads, count => count + 1)
}

const skillText = async ($: EngineInterface, id: string) => {
  const { cwd } = await read($, session)
  const home = (await $.env.get('HOME')) ?? ''
  const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${home}/.claude`
  const installed: unknown = await $.fs
    .read(`${config}/plugins/installed_plugins.json`)
    .then(text => JSON.parse(text) as unknown)
    .catch(() => null)
  for (const place of skillPlaces(id, { cwd, home, config }, installed)) {
    if (await $.fs.exists(place).catch(() => false)) return $.fs.read(place).catch(() => '')
  }

  return ''
}

const skillStarted = async ($: EngineInterface, id: string) => {
  const at = await $.clock.now()
  const before = await read($, skills)
  if (isReview(id)) await update($, session, one => ({ ...one, hasReviewed: true }))
  if (before.some(one => one.id === id && one.status === 'running')) return
  await update($, skills, list => startSkill(list, id, '', at))
  const text = await skillText($, id)
  if (text !== '') await update($, skills, list => fillSkill(list, id, text))
  await record($, finishSkills(before.filter(one => one.status === 'running'), at).map(one => runOf('skill', one.name, one.startedAt, at)))
}

const workflowStarted = async ($: EngineInterface, callId: string, input: Record<string, unknown>, response: Record<string, unknown>) => {
  const word = (value: unknown) => (typeof value === 'string' ? value : '')
  const id = word(response.runId)
  if (id === '') return
  const path = word(response.scriptPath) || word(input.scriptPath)
  const script = word(input.script) || (path === '' ? '' : await $.fs.read(path).catch(() => ''))
  const at = await $.clock.now()
  await update($, workflows, list => {
    const known = list.find(one => one.callId === callId || one.id === id)
    const next = nameWorkflow(known ?? startWorkflow(callId, '', '', at), { id, name: word(response.workflowName), dir: word(response.transcriptDir), script })

    return known === undefined ? [...list, next].slice(-10) : list.map(one => (one === known ? next : one))
  })
  const name = (await read($, workflows)).find(one => one.id === id)?.name ?? ''
  await update($, agents, list => list.map(one => (one.runId === id ? { ...one, origin: `workflow: ${name}` } : one)))
}

// The dock ignores the rows; above the prompt they are the pane's height.
const rowsFor = (isExpanded: boolean) => (isExpanded ? EXPANDED_ROWS : MINI_ROWS)

const act = async ($: EngineInterface, action: Action) => {
  if (action.kind === 'view') {
    const { patch } = action
    if (patch.tab === 'plan') isBacklogStale = true
    if (patch.tab === 'workspace') isChangesStale = true
    const isElsewhere = patch.tab !== undefined || patch.workspace !== undefined
    const shown = await update($, view, one => ({ ...EMPTY_VIEW, ...one, ...(isElsewhere ? { filter: '', visits: (one.visits ?? 0) + 1 } : {}), ...patch }))
    if (patch.isExpanded !== undefined) await $.ui.open({ id: PANE, title: 'Mission Control', rows: rowsFor(patch.isExpanded) })
    const at = await $.clock.now()
    await update($, now, () => at)
    if (patch.workspace === 'branches') {
      // A click leaves the keys with the prompt: what is typed next belongs in the field.
      await quietly(() => openPane($))
      await quietly(() => $.ui.focus({ requestId: PANE, key: filterKey(shown) }))
      await quietly(() => readBranches($))
    }
    if (patch.workspace === 'mrs') await quietly(() => readPlace($))
    if ((patch.tab !== undefined || patch.skills !== undefined) && isMcpShown(shown)) await quietly(() => readTools($))
    if (patch.workspace === 'changes') {
      isChangesStale = false
      await quietly(() => readChanges($))
    } else if (patch.file !== undefined) await quietly(() => readDiff($))
  } else if (action.kind === 'switch') {
    await switchTo($, action.choice)
  } else if (action.kind === 'git') {
    await remoteGit($, action.verb)
  } else if (action.kind === 'mrs') {
    await readMrs($)
  } else if (action.kind === 'trust') {
    await trustPlace($)
  } else if (action.kind === 'send') {
    await $.prompt.submit({ text: action.text, asUser: true })
  } else if (action.kind === 'fill') {
    await $.prompt.fill({ text: action.text })
  } else {
    const shown = await $.ui.view(action.id === MAIN ? {} : { agentId: action.id })
    if (shown.deny !== undefined) $.ui.toast(`Không mở được agent: ${shown.deny}`)
  }
}

// Opened as the session starts, the pane waits undrawn on a narrow terminal:
// that is not shown, so /mc brings it up and the row above the prompt stays.
const isShown = async ($: EngineInterface) => (await $.ui.panes()).some(one => one.id === PANE && one.isPlaced)

const openPane = async ($: EngineInterface) => {
  const at = await $.clock.now()
  await update($, now, () => at)

  return $.ui.open({ id: PANE, title: 'Mission Control', focus: true, rows: rowsFor((await read($, view)).isExpanded) })
}

// `/mc changes`, `/mc branches`, `/mc mr`, `/mc mcp` or a tab's name: where to open the pane.
const patchFor = (word: string, shown: View, isClosed: boolean): Partial<View> | null => {
  if (word === 'changes') return changesPatch
  if (word === 'branches' || word === 'branch') return openBranches(shown, isClosed)
  if (['mr', 'mrs', 'pr', 'prs'].includes(word)) return { tab: 'workspace', workspace: 'mrs' }
  if (word === 'mcp') return { tab: 'skills', skills: 'mcp' }

  return TABS.some(one => one.id === word) ? { tab: word as Tab } : null
}

// The view goes first, so the pane never opens on another.
const openAt = async ($: EngineInterface, patch: Partial<View>) => {
  await act($, { kind: 'view', patch: { ...patch, isExpanded: true } })

  return openPane($)
}

const openBranchList = async ($: EngineInterface) => openAt($, openBranches({ ...EMPTY_VIEW, ...(await read($, view)) }, !(await isShown($))))

// A session takes an MCP tool's result as words alone; any other shape reaches
// the model as an error.
const said = (text: string) => ({ result: text, text })

export const register: Register = (on, options) => {
  config.showBand = options.showBand !== false
  config.motion = options.motion !== false
  config.reviewLines = numberOr(options.reviewLines, 300)
  config.contextPercent = numberOr(options.contextPercent, 80)
  config.gitlabApiUrl = String(options.gitlabApiUrl ?? '').trim()
  config.prompts = { review: String(options.reviewPrompt ?? '').trim() || REVIEW_PROMPT, commit: String(options.commitPrompt ?? '').trim() || COMMIT_PROMPT }
  config.limits = {
    stalledMs: numberOr(options.stalledSeconds, 120) * 1000,
    stalledShellMs: numberOr(options.stalledShellSeconds, 600) * 1000,
    retryCount: numberOr(options.retryCount, 3),
  }

  // ------------------------------------------------------------- session

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'mc', description: 'Mission Control: show or hide the pane, open it at a tab, or pin a repo', argumentHint: '[changes|branches|mr|mcp|<tab>|add <path>|remove <path>]' })
    await quietly(() => $.command.register({ name: 'pull', description: 'git pull --ff-only on the current branch' }))
    await $.tool.register({ name: TOOL_NAME, description: TOOL_DESCRIPTION, inputSchema: INPUT_SCHEMA, isDeferred: false, isConcurrencySafe: true })
    await $.tool.register({ name: PLAN_TOOL_NAME, description: PLAN_TOOL_DESCRIPTION, inputSchema: PLAN_INPUT_SCHEMA, isDeferred: false })
    await quietly(async () => {
      // A reload runs this again: a pane the person closed stays closed.
      const isFirst = (await read($, session)).id === ''
      if (options.openOnStart !== false && isFirst && e.isInteractive) await $.ui.open({ id: PANE, title: 'Mission Control', rows: MINI_ROWS })
    })
    // What a reload cut short is not running any more.
    await quietly(() => update($, mrs, one => ({ ...one, isLoading: false })))
    await quietly(() => update($, branches, (one): Branches => ({ ...one, busy: '' })))
    await load($)
    $.clock.every(1000, () => void quietly(() => tick($)))

    return started
  })

  on('session.end', async ($, e, next) => {
    await quietly(async () => {
      const { id } = await read($, session)
      if (id !== '') await $.store.delete(OTHER + id)
      if (e.reason !== 'clear' && e.reason !== 'resume') return
      for (const one of [calls, asks, offsets, noted, outputAt]) one.clear()
      await update($, session, one => ({ ...EMPTY_SESSION, id: one.id, cwd: one.cwd, effort: one.effort }))
      await update($, skills, () => [])
      await update($, mcpUses, () => ({}))
      await update($, workflows, () => [])
      await update($, agents, () => [])
      await update($, chat, () => [])
      await update($, plan, () => ({ goal: null, steps: [] }))
      await update($, files, () => [])
      await update($, changes, () => NO_CHANGES)
      await update($, branches, () => NO_BRANCHES)
      await update($, view, () => EMPTY_VIEW)
    })

    return next(e)
  })

  // ------------------------------------------------------------- turns

  on('turn.start', async ($, e, next) => {
    await quietly(async () => {
      const at = await $.clock.now()
      if (e.agentId !== undefined) return
      const text = promptText(e.text)
      await update($, session, one => ({
        ...one,
        turn: one.turn + 1,
        turnStartedAt: at,
        isWorking: true,
        goal: text === '' ? one.goal : clip(flat(text), 200),
      }))
      await update($, now, () => at)
      await update($, agents, list => [
        ...list.filter(one => one.id !== MAIN),
        newAgent({ id: MAIN, name: 'main', type: '', origin: '', runId: '' }, at),
      ])
      await say($, 'You', text)
      if (!text.startsWith('/')) return
      const known = (await $.command.list()).filter(one => one.source !== 'builtin').map(one => one.name)
      const typed = typedSkill(text, known)
      if (typed !== '') await skillStarted($, typed)
    })

    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    const id = e.agentId ?? MAIN
    await quietly(async () => {
      const at = await $.clock.now()
      asks.delete(id)
      if (id === MAIN) {
        const effort = String(e.effort ?? '')
        if ((await read($, session)).effort !== effort) await update($, session, one => ({ ...one, effort }))
      }
      // A finished agent that takes a step was resumed.
      await update($, agents, list =>
        patchAgent(list, id, one => ({ ...one, status: 'running', endedAt: 0, lastAt: at, permission: '', model: e.model, effort: String(e.effort ?? '') })),
      )
    })
    const stream = next(e)
    for await (const chunk of stream) {
      outputAt.set(id, Date.now())
      yield chunk
    }
    const result = await stream.result
    if (id === MAIN) isUsageStale = true
    await quietly(async () => {
      const used = result.usage?.output_tokens
      if (typeof used === 'number') await update($, agents, list => patchAgent(list, id, one => ({ ...one, tokens: one.tokens + used })))
    })

    return result
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    await quietly(async () => {
      const at = await $.clock.now()
      const id = e.agentId ?? MAIN
      const hasFailed = e.reason !== 'answer'
      for (const [call, one] of calls) if (one.agentId === id) calls.delete(call)
      asks.delete(id)
      outputAt.delete(id)
      const agent = (await read($, agents)).find(one => one.id === id)
      await update($, agents, list => patchAgent(list, id, one => endAgent(one, hasFailed, at)))
      if (id !== MAIN) {
        if (agent?.runId) await update($, workflows, list => list.map(one => endWorkflowAgent(one, id, hasFailed, at)))
        else if (agent !== undefined && !hasFailed) await record($, [runOf('agent', agent.type || 'agent', agent.startedAt, at)])

        return
      }
      isUsageStale = true
      usageAt = -Infinity
      await update($, session, one => ({ ...one, isWorking: false }))
      await update($, now, () => at)
      await say($, 'Claude', e.answer)
      const { over } = settleSkills(await read($, skills), at)
      if (over.length > 0) {
        await update($, skills, list => settleSkills(list, at).skills)
        await record($, over.map(one => runOf('skill', one.name, one.startedAt, at)))
      }
      for (const one of await read($, repos)) if (one.isHome || one.edits > 0) stale.add(one.root)
    })

    return done
  })

  on('session.compact', async ($, e, next) => {
    const done = await next(e)
    isUsageStale = true
    usageAt = -Infinity

    return done
  })

  on('command.run', { command: 'effort' }, async ($, e, next) => {
    const done = await next(e)
    // What the picker set reaches no hook, only the transcript, a moment later.
    $.clock.after(500, () => void quietly(() => readAnswer($)))

    return done
  })

  // ------------------------------------------------------------- skills

  on('tool.call', { tool: TOOL }, async ($, e) => {
    const report = parseReport(argumentsOf(e))
    if (report === null) return { deny: 'Step not shown: `step` must be a whole number from 1.' }
    const at = await $.clock.now()
    const { found } = reportStep(await read($, skills), report, at)
    if (found === null) return said('No skill is in progress; nothing to show.')
    await update($, skills, list => reportStep(list, report, at).skills)
    if (found.status === 'done') await record($, [runOf('skill', found.name, found.startedAt, at)])
    const { done, total } = stepOf(found)

    return said(`${found.name}: ${done}/${total} done.`)
  }).catch(() => ({ deny: 'Mission Control could not store the step; carry on without it.' }))

  on('tool.call', { tool: PLAN_TOOL }, async ($, e) => {
    const found = parsePlan(argumentsOf(e))
    if ('error' in found) return { deny: `Plan not shown: ${found.error}.` }
    // The pane shows the main conversation's plan; an agent's own is its business.
    if (e.agentId === undefined) await update($, plan, one => ({ goal: found.goal ?? one.goal, steps: found.steps }))

    return said(summary(found.steps))
  }).catch(() => ({ deny: 'Mission Control could not store the plan; carry on without it.' }))

  // A server that connects brings its tools, one that drops takes them along.
  on('state.set', { plugin: 'engine', key: 'servers' }, async ($, e, next) => {
    areToolsStale = true

    return next(e)
  })

  // ------------------------------------------------------------- agents

  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    await quietly(async () => {
      if (started.deny !== undefined || started.agentId === undefined) return
      const id = started.agentId
      const at = await $.clock.now()
      const run = e.workflow
      if (run !== undefined) {
        const callId = e.tool_use_id || run.runId
        await update($, workflows, list => {
          const known = list.find(one => one.callId === callId || one.id === run.runId)
          const base = known ?? { ...startWorkflow(callId, '', '', at), id: run.runId }
          const joined = addWorkflowAgent(base, id, e.description, at)

          return known === undefined ? [...list, joined].slice(-10) : list.map(one => (one === known ? joined : one))
        })
      }
      const flow = run === undefined ? undefined : (await read($, workflows)).find(one => one.id === run.runId || one.callId === e.tool_use_id)
      const skill = (await read($, skills)).findLast(one => one.status === 'running')
      const origin = flow !== undefined ? `workflow: ${flow.name}` : skill !== undefined ? `skill: ${skill.name}` : ''
      await update($, agents, list =>
        addAgent(list, { ...newAgent({ id, name: e.name ?? e.description, type: e.subagentType, origin, runId: run?.runId ?? '' }, at), model: started.model }),
      )
    })

    return started
  })

  on('tool.check', async ($, e, next) => {
    const callId = e.tool_use_id
    const id = e.agentId ?? MAIN
    if (callId !== undefined) {
      await quietly(async () => {
        const input = (e.input ?? {}) as Record<string, unknown>
        calls.set(callId, { agentId: id, tool: e.tool })
        const at = await $.clock.now()
        await update($, agents, list => patchAgent(list, id, one => callStarted(one, callText(e.tool, input), openOf(id), at)))
      })
    }
    const verdict = await next(e)
    if (callId !== undefined && verdict.decision === 'ask') {
      await quietly(async () => {
        asks.set(id, callId)
        const text = callText(e.tool, (e.input ?? {}) as Record<string, unknown>)
        await update($, agents, list => patchAgent(list, id, one => ({ ...one, permission: text })))
      })
    }

    return verdict
  })

  // Only a shell command runs long enough after a yes for the alert to linger.
  on('tool.run', { tool: 'Bash' }, async ($, e, next) => {
    const id = e.agentId ?? MAIN
    if (asks.get(id) === e.tool_use_id) {
      asks.delete(id)
      await quietly(() => update($, agents, list => patchAgent(list, id, one => ({ ...one, permission: '' }))))
    }

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const answer = await next(e)
    if ([TOOL, PLAN_TOOL].includes(String(e.tool))) return answer
    await quietly(async () => {
      const input = e as unknown as Record<string, unknown>
      const hasFailed = answer.deny !== undefined || answer.isError === true
      const said = answer.deny ?? (typeof answer.text === 'string' ? answer.text : '')
      await settled($, { agentId: e.agentId ?? MAIN, callId: e.tool_use_id, tool: e.tool, input }, hasFailed ? errorKeyOf(e.tool, said) : '')
      const tool = String(e.tool)
      if (tool.startsWith('mcp__') && answer.deny === undefined) await update($, mcpUses, all => ({ ...all, [tool]: (all[tool] ?? 0) + 1 }))
      if (hasFailed) return
      if (e.tool === 'Workflow') await workflowStarted($, e.tool_use_id, input, (answer.result ?? {}) as Record<string, unknown>)
      if (e.tool === 'Skill' && e.agentId === undefined && typeof input.skill === 'string') await skillStarted($, input.skill)
    })

    return answer
  })

  // ------------------------------------------------------------- the person

  on('command.run', { command: 'mc' }, async ($, e) => {
    const [verb = '', ...rest] = e.args.trim().split(/\s+/)
    if (verb === 'add' || verb === 'remove') {
      const home = (await $.env.get('HOME')) ?? ''
      const { cwd } = await read($, session)
      const typed = rest.join(' ').replace(/^~(?=\/|$)/, home).replace(/(.)\/+$/, '$1')
      if (typed === '') return { text: `Usage: /mc ${verb} <path>` }
      const path = typed.startsWith('/') ? typed : `${cwd}/${typed}`
      if (verb === 'remove') {
        const known = (await read($, repos)).find(one => one.root === path || one.name === typed)
        if (known === undefined) return { text: `Không có repo ${typed} trong Workspace.` }
        await update($, repos, list => (known.isHome ? list.map(one => (one === known ? { ...one, isPinned: false } : one)) : list.filter(one => one.root !== known.root)))

        return { text: `Đã bỏ ${known.name} khỏi Workspace.` }
      }
      const stat = await $.fs.stat(path).catch(() => null)
      if (stat?.kind !== 'dir') return { text: `Không thấy thư mục ${path}.` }
      const root = await addRepo($, path, one => ({ ...one, isPinned: true }), true)
      stale.add(root)

      return { text: `Đã ghim ${root.split('/').at(-1) ?? root}.` }
    }
    if (verb !== '') {
      const patch = rest.length > 0 ? null : patchFor(verb, { ...EMPTY_VIEW, ...(await read($, view)) }, !(await isShown($)))
      if (patch === null) return { text: 'Usage: /mc, /mc changes, /mc branches, /mc mr, /mc mcp, /mc <tab>, /mc add <path>, /mc remove <path>' }
      const placed = await openAt($, patch)

      return { text: placed.isPlaced ? 'Mission Control open.' : `Pane chưa hiện được: ${placed.reason}` }
    }
    if (await isShown($)) {
      await $.ui.close({ id: PANE })

      return { text: 'Mission Control closed.' }
    }
    const opened = await openPane($)

    return { text: opened.isPlaced ? 'Mission Control open. Phím O P W H S F A R (hoặc 1-8) đổi tab, Esc về ô nhập.' : `Pane chưa hiện được: ${opened.reason}` }
  })

  on('command.run', { command: 'pull' }, async $ => {
    const error = await remoteGit($, 'pull')

    return { text: error === '' ? 'Đã pull.' : `Pull lỗi: ${error}` }
  })

  // A Button's own `hotkey` would draw its digit a second time.
  on('ui.key', { component: 'Pane', requestId: PANE, key: ['1', '2', '3', '4', '5', '6', '7', '8', 'o', 'p', 'w', 'h', 's', 'f', 'a', 'r'] }, async ($, e, next) => {
    // There the letters go into the field that narrows the list.
    if (isShowing({ ...EMPTY_VIEW, ...(await read($, view)) }, 'branches')) return next(e)
    const tab = TABS[Number(e.key) - 1] ?? TABS.find(one => one.letter.toLowerCase() === e.key)
    if (tab === undefined) return next(e)
    await act($, { kind: 'view', patch: isInline ? { tab: tab.id, isExpanded: true } : { tab: tab.id } })

    return {}
  })

  // ------------------------------------------------------------- drawing

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e)
    if (!config.showBand || e.props.hasSurvey || (await isShown($))) return below
    const state = await model($)
    const isFull = contextAlert(state) !== null
    const columns = (e.props.bodyColumns ?? 80) - 2
    const head = bandHead(state, columns)
    const taken = [head?.branch ?? [], head?.sync ?? []].reduce((sum, one) => sum + (one.length === 0 ? 0 : segsWidth(one) + 1), 0)
    const segs = bandLine(state, Math.max(20, columns - taken - (isFull ? 14 : 4)))
    if (segs === null && head === null) return below
    const elements = $.ui.resolve(e)
    const { Box, Button, Text } = elements
    // The mobile apps draw no Client.
    const Client = 'Client' in elements ? elements.Client : null
    const isMoving = Client !== null && config.motion && isLive(state) && (segs ?? []).some(moves)

    const paint = (list: readonly Seg[]): RenderChildren => list.map(one => <Text {...paintOf(one)} dimColor={one.tone === 'dim'} bold={one.isBold ?? false}>{one.text}</Text>)

    return (
      <Box flexDirection="column">
        <Box paddingX={1} gap={1}>
          {head === null ? null : <Button key="band-branch" plain onPress={() => openBranchList($)}>{paint(head.branch)}</Button>}
          {head === null || head.sync.length === 0 ? null : <Button key="band-pull" plain onPress={() => act($, { kind: 'git', verb: 'pull' })}>{paint(head.sync)}</Button>}
          {segs === null ? null : isMoving && Client !== null
            ? <Client key="band" module="./moving.tsx" height={1} props={{ segs: segs.map(one => ({ ...one, paint: paintOf(one) })), lit: LIT }} />
            : <Text wrap="truncate-end">{paint(segs)}</Text>}
          {isFull ? <Button key="band-compact" plain onPress={() => act($, { kind: 'fill', text: '/compact ' })}><Text color="warning">/compact</Text></Button> : null}
          <Button key="band-open" plain onPress={() => openPane($)}><Text dimColor>/mc</Text></Button>
        </Box>
        {below}
      </Box>
    )
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Button, Text } = elements
    const Client = 'Client' in elements ? elements.Client : null
    const Code = 'Code' in elements ? elements.Code : null
    const Input = 'Input' in elements ? elements.Input : null
    const Link = 'Link' in elements ? elements.Link : null
    const columns = e.props.bodyColumns
    const state = await model($)
    isInline = e.props.placement === 'inline'
    const canMove = Client !== null && config.motion && isLive(state)

    const paint = (segs: readonly Seg[], scope?: string): RenderChildren =>
      segs.map(one => (
        <Text {...paintOf(one)} {...hoverOf(one, scope)} dimColor={one.tone === 'dim'} bold={one.isBold ?? false}>{one.text}</Text>
      ))
    // Only the pieces that move are drawn apart; the words between them stay as they are.
    const pieces = (segs: readonly Seg[], key: string): RenderChildren => {
      const runs: Seg[][] = []
      for (const one of segs) {
        const last = runs.at(-1)
        if (last?.[0] !== undefined && (!canMove || moves(last[0]) === moves(one))) last.push(one)
        else runs.push([one])
      }

      return runs.map((run, index) =>
        canMove && Client !== null && run.some(moves) ? (
          <Client key={`move-${key}-${index}`} module="./moving.tsx" width={segsWidth(run)} height={1} props={{ segs: run.map(one => ({ ...one, paint: paintOf(one) })), lit: LIT }} />
        ) : (
          <Box flexShrink={0}><Text wrap="truncate-end">{paint(run)}</Text></Box>
        ),
      )
    }
    const drawMap = ({ root, rows }: { root: string; rows: number }) => {
      if (Client === null) return <Text dimColor>Bản đồ chỉ vẽ được trong terminal và app desktop.</Text>
      const touched = state.files.filter(one => one.root === root && one.path.startsWith(`${root}/`))
      const plots = plotsFor(root, touched.map(one => one.path.slice(root.length + 1)), columns, rows)
      const lights = lightsOf(plots, touched, root)

      return <Client key="map" module="./map.tsx" width={columns} height={rows + 1} props={{ plots: named(plots, lights), lights, columns, rows, isLive: canMove }} />
    }
    const draw = (part: string) => (row: Row, y: number) => (
      <Box flexDirection="row" {...(row[0]?.code !== undefined || row[0]?.input !== undefined ? {} : { height: row[0]?.map === undefined ? 1 : row[0].map.rows + 1 })} flexShrink={0}>
        {row.map((item, x) => {
          const { action } = item
          if (item.map !== undefined) return drawMap(item.map)
          if (item.code !== undefined) {
            return Code === null ? <Text>{item.code.source}</Text> : <Box width={columns}><Code format="diff" source={item.code.source} path={item.code.path} /></Box>
          }
          if (item.input !== undefined) {
            return Input === null ? <Text dimColor>Ô lọc chỉ có trong terminal và app desktop.</Text> : (
              <Input
                key={item.input.key}
                label="Lọc"
                placeholder={item.input.placeholder}
                submitLabel="chọn"
                autoFocus
                onInput={(value: string) => void quietly(() => update($, view, one => ({ ...one, filter: value })))}
                onSubmit={(value: string) => void quietly(() => pick($, value))}
              />
            )
          }
          if (item.link !== undefined && Link !== null) return <Box flexShrink={0}><Link href={item.link}>{paint(item.segs)}</Link></Box>
          if (action === undefined) return pieces(item.segs, `${part}-${y}-${x}`)
          const key = item.key ?? ''
          // A button holds no moving part: the mark at its start stands before it.
          const [first] = item.segs
          const isMarked = canMove && first !== undefined && moves(first)

          return [
            ...(isMarked ? [pieces([first], `${part}-${y}-${x}`)] : []),
            <Button key={key} plain hover={{ scope: scopeOf(key), inverse: false }} onPress={() => act($, action)}>{paint(isMarked ? item.segs.slice(1) : item.segs, scopeOf(key))}</Button>,
          ]
        })}
      </Box>
    )

    // One drawing holds 100,000 characters; past that the engine shows nothing.
    const whole = (rows: RenderElement[]) => {
      const count = fitting(rows.map(one => JSON.stringify(one).length), 80000)

      return count === rows.length ? rows : [...rows.slice(0, count), <Text dimColor>{`… còn ${rows.length - count} dòng chưa hiện`}</Text>]
    }
    if (isInline && !state.view.isExpanded) return <Box flexDirection="column" width={columns}>{miniRows(state, columns).map(draw('mini'))}</Box>
    // The frame above the prompt fits its tree and scrolls it itself.
    if (isInline) {
      return <Box flexDirection="column" width={columns}>{whole(expandedRows(state, columns).map(draw('all')))}</Box>
    }

    return (
      <Box flexDirection="column" width={columns}>
        <Box flexDirection="column" flexShrink={0}>{headRows(state, columns).map(draw('head'))}</Box>
        <Box flexDirection="column" overflowY="scroll">{whole(bodyRows(state, columns).map(draw('body')))}</Box>
      </Box>
    )
  })
}

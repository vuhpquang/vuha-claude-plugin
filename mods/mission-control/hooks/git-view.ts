// The Changes and Branches of the Workspace tab, and the way to them from the head of the pane.
import type { FileChange, Repo, View } from '../types'
import { filterRefs, newBranch } from './branches'
import type { Choice } from './branches'
import { fillTarget, isPlainPath, letterOf, LETTER_TONE } from './changes'
import { pagesOf, sourceOf, splitRows } from './diff'
import { ago, clip, line, seg, segsWidth, wrap } from './format'
import type { Seg } from './format'
import { blank, button, flow, note, press, section, shortPath, text, WIDE } from './rows'
import type { Item, Row } from './rows'
import type { Model } from './view'

const MAX_FILES = 40
const MAX_LOCALS = 30
const MAX_REMOTES = 20

export const filterKey = ({ visits }: View) => `branch-filter-${visits}`

const homeOf = (model: Model) => model.repos.find(one => one.isHome)

export const isShowing = (view: View, what: View['workspace']) => view.tab === 'workspace' && view.workspace === what

// `isClosed`: the pane was opened for the list alone, and closes with it.
export const openBranches = (view: View, isClosed = false): Partial<View> => ({
  tab: 'workspace',
  workspace: 'branches',
  back: isShowing(view, 'branches') && view.back !== null ? { ...view.back, isClosed } : { tab: view.tab, isExpanded: view.isExpanded, isClosed },
})

// Back to where the branch list was opened from.
export const backPatch = ({ back }: View): Partial<View> => ({ workspace: 'repos', back: null, ...(back === null ? {} : { tab: back.tab }) })

export const branchPatch = ({ view }: Model): Partial<View> => (isShowing(view, 'branches') ? backPatch(view) : openBranches(view))

export const changesPatch: Partial<View> = { tab: 'workspace', workspace: 'changes' }

const syncOf = ({ ahead = 0, behind = 0 }: Repo) => `${behind > 0 ? ` ↓${behind}` : ''}${ahead > 0 ? ` ↑${ahead}` : ''}`

export const branchSegs = (repo: Repo, isOpen = false): Seg[] => [seg(`⑂ ${repo.branch}`, 'info'), seg(syncOf(repo), 'warn'), seg(isOpen ? ' ▴' : ' ▾', 'dim')]

// What stands before the row above the prompt while the pane is closed: the branch, and what a pull would do.
export const bandHead = (model: Model, columns: number): { branch: Seg[]; sync: Seg[] } | null => {
  const home = homeOf(model)
  if (home === undefined || home.branch === '') return null
  const isPulling = model.branches.busy === 'pull'
  const sync = syncOf(home)

  return {
    branch: [seg(clip(`⑂ ${home.branch}`, columns >= WIDE ? 36 : 16), 'info'), ...(home.files > 0 ? [seg('*', 'warn')] : [])],
    sync: home.hasUpstream === false ? [] : isPulling ? [seg('↻ đang pull…', 'run')] : [seg('↻', 'dim'), ...(sync === '' ? [] : [seg(sync, 'warn')])],
  }
}

// ------------------------------------------------------------- branches

const choose = (choice: Choice, segs: Seg[], right: Seg[], columns: number): Row =>
  press(line(segs, columns, right), columns, { kind: 'switch', choice }, `branch-${choice.isNew ? 'new' : (choice.remote ?? choice.name)}`)

export const branchRows = (model: Model, columns: number): Row[] => {
  const { branches, view, session, now } = model
  const home = homeOf(model)
  if (home === undefined || home.branch === '') return section('Branches', '', columns, note('Thư mục này không phải git repo.', columns))
  const isRead = branches.root === home.root
  const list = isRead ? branches.list : []
  const found = filterRefs(list, view.filter)
  const locals = found.filter(one => one.remote === null)
  const remotes = found.filter(one => one.remote !== null)
  const fresh = newBranch(list, view.filter)
  const { behind = 0, hasUpstream = true } = home
  const busy = { switch: 'Đang chuyển nhánh…', fetch: 'Đang fetch…', pull: 'Đang pull…', '': '' }[branches.busy]
  const group = (title: string, refs: typeof found, most: number): Row[] =>
    refs.length === 0
      ? []
      : [
          text(line([seg(title, 'dim', true)], columns, [seg(`${refs.length}`, 'dim')])),
          ...refs.slice(0, most).map((one): Row => {
            const isCurrent = one.remote === null && one.name === home.branch
            const right = isCurrent ? [seg('đang dùng', 'run')] : one.at === 0 ? [] : [seg(ago(now - one.at), 'dim')]

            return choose({ name: one.name, remote: one.remote, isNew: false }, [seg(isCurrent ? '● ' : one.remote === null ? '○ ' : '◌ ', isCurrent ? 'run' : 'dim'), seg(one.remote ?? one.name, 'normal', isCurrent)], right, columns)
          }),
          ...(refs.length > most ? note(`  +${refs.length - most} nhánh nữa, gõ để lọc`, columns) : []),
          blank,
        ]

  return section('Branches', !isRead ? '' : view.filter.trim() === '' ? `${list.length} nhánh` : `${found.length}/${list.length} khớp`, columns, [
    [{ segs: [], input: { key: filterKey(view), placeholder: 'gõ để lọc, hoặc tên nhánh mới' } }],
    ...flow([...(hasUpstream ? [button(behind > 0 ? `↓ Pull ${behind}` : '↓ Pull', { kind: 'git', verb: 'pull' }, 'git-pull')] : []), button('⇣ Fetch', { kind: 'git', verb: 'fetch' }, 'git-fetch')], columns),
    ...(hasUpstream ? [] : note('Nhánh này chưa có upstream nên chưa pull được.', columns)),
    ...(busy === '' ? [] : [text([seg('◐ ', 'run'), seg(busy)])]),
    ...(branches.error === '' ? [] : wrap(branches.error, columns - 2, 6).map((one, at) => text([seg(at === 0 ? '! ' : '  ', 'bad', true), seg(one, 'bad')]))),
    ...(session.isWorking ? wrap('Claude đang làm việc: đổi nhánh lúc này sẽ đổi luôn file nó đang sửa.', columns - 2).map((one, at) => text([seg(at === 0 ? '! ' : '  ', 'warn'), seg(one, 'warn')])) : []),
    ...(home.files > 0 ? note(`${home.files} file chưa commit sẽ theo sang nhánh mới; git từ chối nếu chúng bị ghi đè.`, columns) : []),
    blank,
    ...(fresh === null ? [] : [choose(fresh, [seg('+ ', 'ok', true), seg('Tạo nhánh '), seg(fresh.name, 'info', true)], [], columns), blank]),
    ...(!isRead ? note('Đang đọc danh sách nhánh…', columns) : found.length === 0 && fresh === null ? note(`Không có nhánh nào khớp “${view.filter}”.`, columns) : []),
    ...group('Local', locals, MAX_LOCALS),
    ...group('Remote', remotes, MAX_REMOTES),
  ])
}

// ------------------------------------------------------------- changes

const lines = ({ added, removed }: Pick<FileChange, 'added' | 'removed'>): Seg[] => [seg(`+${added}`, 'ok'), seg(' '), seg(`-${removed}`, 'bad')]

const pathSegs = (path: string, columns: number, isOpen: boolean): Seg[] => {
  const shown = shortPath(path, columns)
  const at = shown.lastIndexOf('/') + 1

  return [seg(shown.slice(0, at), 'dim'), seg(shown.slice(at), 'normal', isOpen)]
}

const diffPart = (model: Model, file: FileChange, columns: number): Row[] => {
  const { diff, view } = model
  if (diff.path !== file.path) return [...note('  Đang đọc diff…', columns), blank]
  if (diff.rows.length === 0) return [...note('  Không có diff dạng chữ: file nhị phân, chỉ đổi quyền, hoặc file rỗng.', columns), blank]
  const pages = pagesOf(diff.rows, view.isSplit ? 40 : 200)
  const page = Math.min(view.page, pages.length - 1)
  const rows = pages[page] ?? []
  const turn = (label: string, to: number): Item => button(label, { kind: 'view', patch: { page: to } }, `page-${to}`)

  return [
    ...(view.isSplit ? splitRows(rows, columns).map(text) : [[{ segs: [], code: { source: sourceOf(rows), path: file.path } }]]),
    ...(pages.length > 1 ? flow([...(page > 0 ? [turn('‹ Trước', page - 1)] : []), { segs: [seg(`trang ${page + 1}/${pages.length}`, 'dim')] }, ...(page < pages.length - 1 ? [turn('Sau ›', page + 1)] : [])], columns) : []),
    blank,
  ]
}

export const changesRows = (model: Model, columns: number): Row[] => {
  const { changes, view, prompts } = model
  const home = homeOf(model)
  if (home === undefined || home.branch === '') return section('Changes', '', columns, note('Thư mục này không phải git repo.', columns))
  const isRead = changes.root === home.root
  const files = isRead ? changes.files : []
  const open = files.find(one => one.path === view.file)
  const total = files.reduce((sum, one) => ({ added: sum.added + one.added, removed: sum.removed + one.removed }), { added: 0, removed: 0 })
  const ahead = home.ahead ?? 0
  // An open file past the cut stays in the list.
  const shown = files.filter((one, at) => at < MAX_FILES || one === open)
  const buttons: Item[] = [
    ...(files.length > 0 ? [button(open === undefined ? 'Review' : 'Review file này', { kind: isPlainPath(open?.path ?? '') ? 'send' : 'fill', text: fillTarget(prompts.review, open?.path ?? '') }, 'review-changes')] : []),
    ...(files.length > 0 ? [button('↑ Commit + push', { kind: 'send', text: prompts.commit }, 'commit-push')] : []),
    ...(files.length === 0 && ahead > 0 ? [button(`↑ Push ${ahead} commit`, { kind: 'send', text: "Push the current branch's commits to its upstream, then report the result." }, 'commit-push')] : []),
    ...(open === undefined ? [] : [button(view.isSplit ? 'Unified' : 'Side by side', { kind: 'view', patch: { isSplit: !view.isSplit, page: 0 } }, 'diff-mode')]),
  ]

  return section('Changes', files.length === 0 ? '' : `${files.length} file · +${total.added} -${total.removed}`, columns, [
    ...(buttons.length > 0 ? [...flow(buttons, columns), blank] : []),
    ...(changes.note !== '' && isRead
      ? note(changes.note, columns)
      : !isRead
        ? note('Đang đọc thay đổi…', columns)
        : files.length === 0
          ? note(ahead > 0 ? `Không còn gì để commit, còn ${ahead} commit chưa push.` : 'Không có thay đổi nào chưa commit.', columns)
          : []),
    ...shown.flatMap((one): Row[] => {
      const isOpen = one === open
      const letter = letterOf(one.status)
      const right = [...lines(one), seg(isOpen ? ' ▾' : ' ▸', 'dim')]
      const head = press(
        line([seg(`${letter} `, LETTER_TONE[letter] ?? 'normal', true), ...pathSegs(one.path, columns - segsWidth(right) - 3, isOpen)], columns, right),
        columns,
        { kind: 'view', patch: { file: isOpen ? '' : one.path, page: 0 } },
        `change-${one.path}`,
      )

      return isOpen ? [head, ...diffPart(model, one, columns)] : [head]
    }),
    ...(files.length > shown.length ? note(`+${files.length - shown.length} file nữa`, columns) : []),
  ])
}

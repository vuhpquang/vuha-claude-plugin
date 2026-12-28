// The merge requests of the Workspace tab.
import type { MergeRequest } from '../types'
import { clipSegs, flat, line, moment, seg, segsWidth, wrap } from './format'
import { badgeOf, isPlainUrl } from './gitlab'
import { button, flow, note, section, text } from './rows'
import type { Item, Row } from './rows'
import type { Model } from './view'

const mrRow = (one: MergeRequest, group: string, columns: number): Row[] => {
  const { text: status, tone } = badgeOf(one)
  const isPlain = isPlainUrl(one.url)
  const review: Item[] = isPlain ? [button('Review', { kind: 'send', text: `Review this GitLab merge request: ${one.url}` }, `mr-${group}-${one.id}`)] : []
  const room = columns - review.reduce((sum, item) => sum + segsWidth(item.segs) + 1, 0)
  const mark = seg('● ', tone)
  const number = seg(`!${one.iid}`, 'info')
  const title = clipSegs([seg(` ${flat(one.title)}`, 'normal', true)], Math.max(0, room - segsWidth([mark, number])))

  return [
    [
      { segs: [mark] },
      { segs: [number], ...(isPlain ? { link: one.url } : {}) },
      { segs: [...title, seg(' '.repeat(Math.max(0, columns - segsWidth([mark, number, ...title]) - (columns - room) + review.length)))] },
      ...review,
    ],
    text(line([
      seg('  '),
      seg(status, tone),
      seg([one.project, group === 'review' && one.author !== '' ? `@${one.author}` : '', one.notes > 0 ? `${one.notes} comment` : ''].filter(Boolean).map(part => ` · ${flat(part)}`).join(''), 'dim'),
    ], columns)),
  ]
}

export const mrRows = (model: Model, columns: number): Row[] => {
  const { mrs, now } = model
  const isRead = mrs.at > 0
  const group = (title: string, list: readonly MergeRequest[], key: string): Row[] =>
    section(title, `${list.length}`, columns, list.length === 0 ? note('Không có MR nào đang mở.', columns) : list.flatMap(one => mrRow(one, key, columns)))

  return [
    ...flow([button('↻ Làm mới', { kind: 'mrs' }, 'mrs-refresh'), ...(mrs.isLoading ? [{ segs: [seg('◐ ', 'run'), seg('Đang đọc GitLab…')] }] : isRead ? [{ segs: [seg(`lúc ${moment(mrs.at, now)}`, 'dim')] }] : [])], columns),
    ...(mrs.error === '' ? [] : wrap(mrs.error, columns - 2, 4).map((one, at) => text([seg(at === 0 ? '! ' : '  ', 'bad', true), seg(one, 'bad')]))),
    text([seg(' ')]),
    ...(isRead ? [...group('Chờ bạn review', mrs.toReview, 'review'), ...group('MR của bạn', mrs.mine, 'mine')] : []),
  ]
}

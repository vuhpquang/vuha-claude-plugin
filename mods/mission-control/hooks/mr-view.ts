// The merge requests of the Workspace tab, in the words of the site they are on.
import type { MergeRequest, Place } from '../types'
import { clip, clipSegs, flat, line, moment, seg, segsWidth, wrap } from './format'
import { groupsOf, isPlainUrl, stateTone } from './requests'
import { blank, button, flow, note, section, text } from './rows'
import type { Item, Row } from './rows'
import type { Model } from './view'

export const requestWord = (place: Place | null) => (place?.kind === 'github' ? 'PR' : 'MR')

const requestRows = (one: MergeRequest, place: Place, columns: number): Row[] => {
  const isPlain = isPlainUrl(one.url)
  const kind = place.kind === 'github' ? 'GitHub pull request' : 'GitLab merge request'
  const review: Item[] = isPlain ? [button('Review', { kind: 'send', text: `Review this ${kind}: ${one.url}` }, `request-${one.number}`)] : []
  const room = columns - review.reduce((sum, item) => sum + segsWidth(item.segs) + 1, 0)
  const mark = seg('● ', stateTone(one.state))
  const number = seg(`${place.kind === 'github' ? '#' : '!'}${one.number}`, 'info')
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
      seg(one.state, stateTone(one.state)),
      seg([one.author === '' ? '' : `@${one.author}`, flat(one.branch), one.notes > 0 ? `${one.notes} comment` : ''].filter(Boolean).map(part => ` · ${part}`).join(''), 'dim'),
    ], columns)),
  ]
}

export const mrRows = (model: Model, columns: number): Row[] => {
  const { mrs, now } = model
  const { place } = mrs
  const word = requestWord(place)
  const home = model.repos.find(one => one.isHome)
  if (home === undefined || home.branch === '') return section(word, '', columns, note('Thư mục này không phải git repo.', columns))
  if (mrs.root !== home.root) return section(word, '', columns, note('Đang đọc remote của repo…', columns))
  if (place === null) return section(word, '', columns, note('Repo này không có remote GitHub hay GitLab nào đọc được.', columns))
  const head = section(place.kind === 'github' ? 'GitHub' : 'GitLab', '', columns, [text(line([seg(`${place.host} · `, 'dim'), seg(place.path)], columns))]).slice(0, -1)
  if (!mrs.isKnown) {
    return [
      ...head,
      blank,
      ...wrap(`Đọc ${word} sẽ gửi token của bạn tới ${place.api}. Địa chỉ này lấy từ remote của repo, nên chỉ cho phép khi đó đúng là máy chủ của bạn.`, columns - 2).map((one, at) => text([seg(at === 0 ? '! ' : '  ', 'warn', true), seg(one, 'warn')])),
      blank,
      [button(clip(`Cho phép ${place.host}`, columns - 2), { kind: 'trust' }, 'trust-host')],
    ]
  }
  const groups = groupsOf(mrs.list, home.branch)

  return [
    ...head,
    ...flow([button('↻ Làm mới', { kind: 'mrs' }, 'mrs-refresh'), ...(mrs.isLoading ? [{ segs: [seg('◐ ', 'run'), seg('Đang đọc…')] }] : mrs.at > 0 ? [{ segs: [seg(`đọc lúc ${moment(mrs.at, now)}`, 'dim')] }] : [])], columns),
    ...(mrs.error === '' ? [] : wrap(mrs.error, columns - 2, 4).map((one, at) => text([seg(at === 0 ? '! ' : '  ', 'bad', true), seg(one, 'bad')]))),
    blank,
    ...(mrs.at === 0
      ? note(`Bấm Làm mới để đọc ${word} đang mở. Mission Control không tự gọi ${place.host}.`, columns)
      : groups.length === 0
        ? note(`Repo này không có ${word} nào đang mở.`, columns)
        : groups.flatMap(group => section(group.title, `${group.list.length}`, columns, group.list.flatMap(one => requestRows(one, place, columns))))),
  ]
}

import { expect, test } from 'claude-code/testing'

import { moving, seg, segsWidth } from '../hooks/format'
import { frameOf } from '../hooks/motion'

const words = (segs: readonly { text: string }[]) => segs.map(one => one.text).join('')

test('no frame changes how wide a row is, and what does not move stays', () => {
  const row = [seg('◐ ', 'run'), seg('tên việc'), moving(seg('─'.repeat(40), 'dim'), 'forth'), moving(seg('╌╌╌', 'run'), 'back'), moving(seg('███░░'), 'shine'), moving(seg('│'), 'down', 1)]
  for (let tick = 0; tick < 120; tick += 1) {
    const frame = frameOf(row, tick)
    expect(segsWidth(frame)).toBe(segsWidth(row))
    expect(words(frame)).toContain('tên việc')
  }
})

test('a packet runs the way the call goes', () => {
  const at = (motion: 'forth' | 'back', tick: number) => words(frameOf([moving(seg('─'.repeat(10)), motion)], tick)).indexOf('●')
  expect([at('forth', 2), at('forth', 3)]).toEqual([2, 3])
  expect([at('back', 2), at('back', 3)]).toEqual([7, 6])
})

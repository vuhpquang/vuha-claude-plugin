import { expect, test } from 'claude-code/testing'

import { changedPaths, labelOf, lightsOf, named, parseTree, plotsOf } from '../hooks/atlas'
import { width } from '../hooks/format'
import { colorsAt, dotsOf, fileAt, isResting } from '../hooks/glow'

const some = (count: number) => Array.from({ length: count }, (_, index) => ({ path: `${['src/ui', 'src/api', 'docs', 'tests/deep/er', ''][index % 5]}/f${index}.ts`.replace(/^\//, ''), size: (index * 977) % 40000 }))

test('git lists become files, odd rows are passed over', () => {
  expect(parseTree('100644 blob abc     120\tsrc/a b.ts\u0000160000 commit abc       -\tsub\u0000100644 blob abc 5\tx\u001b[2J.ts\u0000')).toEqual([{ path: 'src/a b.ts', size: 120 }])
  expect(changedPaths('# branch.head main\n1 .M N... 100644 100644 100644 a b src/a b.ts\n2 R. N... 1 1 1 a b R100 new.ts\told.ts\n? x.ts\n? dir/\n')).toEqual(['src/a b.ts', 'new.ts', 'x.ts'])
})

test('plots fill the map without overlap, and every file has its cells while there is room', () => {
  for (const [count, columns, rows] of [[1, 28, 7], [3, 86, 8], [107, 86, 14], [600, 50, 10], [4000, 160, 16]] as const) {
    const plots = plotsOf(some(count), columns, rows)
    const dots = dotsOf(plots, columns, rows)
    expect(new Set(dots.map(one => `${one.x},${one.y}`)).size).toBe(dots.length)
    expect(plots.reduce((sum, one) => sum + one.names.length, 0)).toBe(count)
    for (const plot of plots) {
      expect(plot.x + plot.columns <= columns && plot.y + plot.rows <= rows && plot.rows >= 2).toBe(true)
      expect(plot.runs.reduce((sum, one) => sum + one, 0)).toBe(plot.columns * (plot.rows - 1) * 2)
      expect(width(labelOf(plot.label, plot.columns)) <= plot.columns).toBe(true)
      if (plot.names.length <= plot.columns) expect(Math.min(...plot.runs)).toBeGreaterThan(0)
    }
  }
})

test('an edited file lights its own cells, cools down, and the map comes to rest', () => {
  const plots = plotsOf(some(40), 60, 10)
  const files = [{ path: '/r/docs/f2.ts', root: '/r', isEdit: true, at: 100000 }, { path: '/r/nowhere.ts', root: '/r', isEdit: true, at: 1 }]
  const lights = lightsOf(plots, files, '/r')
  expect(lights.length).toBe(1)
  const map = { plots, lights, columns: 60, rows: 10, isLive: false }
  const dots = dotsOf(plots, 60, 10)
  const cell = dots.find(one => one.plot === lights[0]?.plot && one.tile === lights[0]?.tile)
  if (cell === undefined) throw new Error('no cell')
  expect(fileAt(dots, map, cell.x, Math.floor(cell.y / 2)) !== null).toBe(true)
  const color = (now: number) => colorsAt(dots, map, now, true)[cell.y]?.[cell.x]
  expect(color(100000) === color(160000)).toBe(false)
  expect(color(160000)).toBe(color(900000))
  expect([isResting(lights, false, 110000), isResting(lights, false, 160000), isResting(lights, true, 160000)]).toEqual([false, true, false])
})

test('a name with control or bidi characters never reaches the map, nor lights it', () => {
  const bad = ['src/a\u001b[2J.ts', 'src/b\u202egnp.ts', 'x\u0007/c.ts']
  const plots = plotsOf([...some(10), ...bad.map(path => ({ path, size: 2000 }))], 60, 10)
  expect(plots.flatMap(one => one.names).length).toBe(10)
  expect(lightsOf(plots, bad.map(path => ({ path: `/r/${path}`, root: '/r', isEdit: true, at: 1 })), '/r')).toEqual([])
  expect(plotsOf([{ path: bad[0] ?? '', size: 1 }], 60, 10)).toEqual([])
})

test('a big repository sends no more names than one drawing holds', () => {
  const many = Array.from({ length: 4000 }, (_, index) => ({ path: `packages/module-${index % 40}/src/components/SomeComponentName${index}.tsx`, size: 900 }))
  const plots = plotsOf(many, 107, 16)
  const lights = lightsOf(plots, [{ path: `/r/${many[7]?.path}`, root: '/r', isEdit: true, at: 1 }], '/r')
  const sent = named(plots, lights)
  expect(JSON.stringify({ plots: sent, lights }).length).toBeLessThan(60000)
  expect(sent[lights[0]?.plot ?? 0]?.names[lights[0]?.tile ?? 0]).toBe(many[7]?.path)
})

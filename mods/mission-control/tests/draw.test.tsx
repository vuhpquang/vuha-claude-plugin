import { expect, test } from 'claude-code/testing'

import { TABS } from '../hooks/view'
import { full } from './model'

const pane = (columns: number, placement: 'dock' | 'inline') =>
  ({
    plugin: 'mission-control',
    component: 'Pane',
    requestId: 'mission-control',
    surface: 'terminal',
    props: { title: 'Mission Control', isFocused: true, bodyColumns: columns, placement, scroll: { offset: 0, bodyRows: 40 }, view: {} },
  }) as const

// The engine drops a whole drawing for one bad element, so each tab is drawn
// for real, with long names in every place and everything going on at once.
for (const { id } of TABS) {
  test(`the engine takes the drawing of ${id}, wide and narrow`, async ($, on) => {
    const state: Record<string, unknown> = { ...full() }
    on('state.get', (_, e) => ({ value: { value: state[(e as unknown as { key: string }).key], version: 1 } }))
    for (const [placement, columns] of [['dock', 85], ['dock', 28], ['inline', 72]] as const) {
      for (const diagram of id === 'workflow' || id === 'workspace' ? (['timeline', 'flow', 'sequence'] as const) : (['timeline'] as const)) {
        const base = full()
        const workspace = ({ timeline: 'repos', flow: 'changes', sequence: columns > 80 ? 'branches' : 'mrs' } as const)[diagram]
        state.view = { ...base.view, tab: id, diagram, workspace, file: 'new.ts', isExpanded: true }
        const ui = await $.ui.mount(pane(columns, placement))
        if ((await ui.find({ key: `tab-${id}` })) === undefined) throw new Error(`nothing drawn: ${placement} ${columns} ${diagram}`)
        await ui.unmount()
      }
    }
  })
}

test('a list too long for one drawing is cut, not dropped', async ($, on) => {
  const base = full()
  const state: Record<string, unknown> = {
    ...base,
    view: { ...base.view, tab: 'plan' },
    plan: { goal: 'x', steps: Array.from({ length: 1500 }, (_, index) => ({ title: `Bước ${index} dài dài dài dài`, status: 'pending' })) },
  }
  on('state.get', (_, e) => ({ value: { value: state[(e as unknown as { key: string }).key], version: 1 } }))
  const ui = await $.ui.mount(pane(85, 'dock'))
  expect(await ui.find({ type: 'Text', text: /dòng chưa hiện/ })).toBeDefined()
  await ui.unmount()
})

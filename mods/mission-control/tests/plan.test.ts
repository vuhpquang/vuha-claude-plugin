import { expect, test } from 'claude-code/testing'

import { columnsOf, compareIds, parseChecklist, parseConfig, parseTask } from '../hooks/backlog'
import { parsePlan, progress, summary } from '../hooks/plan'

test('accepts a plan, trims it and keeps notes only when given', async () => {
  expect(
    parsePlan({
      goal: ' Ship it ',
      steps: [
        { title: ' Read code ', status: 'done', note: ' found 2 callers ' },
        { title: 'Fix', status: 'in_progress', note: '' },
        { title: 'Test', status: 'pending' },
      ],
    }),
  ).toEqual({
    goal: 'Ship it',
    steps: [
      { title: 'Read code', status: 'done', note: 'found 2 callers' },
      { title: 'Fix', status: 'in_progress' },
      { title: 'Test', status: 'pending' },
    ],
  })
})

test('refuses a plan the panel cannot show, saying why', async () => {
  expect(parsePlan(null)).toEqual({ error: 'input must be an object with a steps array' })
  expect(parsePlan({ steps: 'x' })).toEqual({ error: 'steps must be an array' })
  expect(parsePlan({ steps: [{ title: '', status: 'done' }] })).toEqual({ error: 'step 1 needs a title' })
  expect(parsePlan({ steps: [{ title: 'a', status: 'doing' }] })).toEqual({
    error: 'step 1 has status "doing"; use pending, in_progress or done',
  })
})

test('progress, the summary the model reads back', async () => {
  const steps = [
    { title: 'a', status: 'done' as const },
    { title: 'b', status: 'in_progress' as const },
    { title: 'c', status: 'pending' as const },
  ]

  expect(progress(steps)).toEqual({ done: 1, total: 3, current: steps[1], isFinished: false })
  expect(summary(steps)).toBe('Plan updated: 1/3 done, now: b.')
  expect(progress(steps.map(s => ({ ...s, status: 'done' as const }))).isFinished).toBe(true)
})

const TASK = `---
id: back-12
title: >-
  Keep the pane
  readable
status: In Progress
assignee:
  - '@me'
priority: high
ordinal: 2000
workflow_history:
  - at: '2026-01-01'
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Rows must fit.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 No row wraps
- [ ] #2 Narrow too
<!-- AC:END -->

## Definition of Done
- [ ] other
`

test('a Backlog.md task file is read: folded title, status, criteria', () => {
  expect(parseTask('/p/a.md', TASK)).toEqual({
    id: 'BACK-12', title: 'Keep the pane readable', status: 'In Progress', priority: 'high', ordinal: 2000, description: 'Rows must fit.',
    checks: [{ text: 'No row wraps', isDone: true }, { text: 'Narrow too', isDone: false }], path: '/p/a.md',
  })
  expect(parseTask('/p/b.md', TASK.replaceAll('\n', '\r\n'))?.title).toBe('Keep the pane readable')
  expect(parseTask('/p/readme.md', '# Tasks')).toBe(null)
  expect(parseTask('/p/x.md', '---\nid: task-1\n---\n')).toBe(null)
  expect(parseTask('/p/c.md', '---\nid: task-1\ntitle: "Say \\"hi\\": now"\nstatus: "Done"\n---')).toMatchObject({ title: 'Say "hi": now', status: 'Done' })
})

test('the config names the columns, and a folder inside the project only', () => {
  expect(parseConfig('statuses: ["To Do", "Doing, now", "Done"]\n').statuses).toEqual(['To Do', 'Doing, now', 'Done'])
  expect(parseConfig('statuses:\n  - A\n  - B\n').statuses).toEqual(['A', 'B'])
  expect(parseConfig('backlog_directory: ./docs/tasks/').folder).toBe('docs/tasks')
  expect(parseConfig('backlog_directory: ../../secret').folder).toBe('')
  expect(parseConfig('backlog_directory: /etc').folder).toBe('')
  expect(parseConfig('').statuses).toEqual(['To Do', 'In Progress', 'Done'])
})

test('the board puts work in progress first, then by priority, and keeps an unknown status', () => {
  const task = (id: string, status: string, priority = '') => ({ id, title: id, status, priority, ordinal: null, description: '', checks: [], path: '' })
  const tasks = [task('T-10', 'to do'), task('T-9', 'To Do'), task('T-3', 'To Do', 'high'), task('T-1', 'Done'), task('T-2', 'In Progress'), task('T-4', 'Blocked')]
  const board = columnsOf({ source: 'backlog/tasks', statuses: ['To Do', 'In Progress', 'Done'], tasks, total: 6 })
  expect(board.map(one => [one.status, one.kind, one.tasks.map(each => each.id)])).toEqual([
    ['In Progress', 'active', ['T-2']],
    ['Blocked', 'active', ['T-4']],
    ['To Do', 'open', ['T-3', 'T-9', 'T-10']],
    ['Done', 'done', ['T-1']],
  ])
  expect(compareIds('T-4.2', 'T-4.10') < 0).toBe(true)
})

test('a plain checklist is a backlog too', () => {
  const tasks = parseChecklist('TODO.md', '# Todo\n- [ ] Một\n* [x] Hai\n```\n- [ ] no\n```\n')
  expect(tasks.map(one => [one.id, one.title, one.status])).toEqual([['#1', 'Một', 'To Do'], ['#2', 'Hai', 'Done']])
})

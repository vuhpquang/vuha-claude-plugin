import { expect, test } from 'claude-code/testing'

import { firstPrompt, idOf } from '../hooks/resume'

test('the first prompt the person wrote is the title', () => {
  const head = [
    JSON.stringify({ type: 'user', message: { role: 'user', content: '<local-command-caveat>skip me</local-command-caveat>' } }),
    'not json at all',
    JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: 'hi' } }),
    JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'thêm mục Resume\n vào history' }] } }),
  ].join('\n')

  expect(firstPrompt(head)).toBe('thêm mục Resume vào history')
})

test('a command shows as its name and arguments', () => {
  const head = JSON.stringify({ type: 'user', message: { role: 'user', content: '<command-name>/mc</command-name><command-args>add x</command-args>' } })

  expect(firstPrompt(head)).toBe('/mc add x')
})

test('a transcript with no prompt has no title, and a non-transcript file has no id', () => {
  expect(firstPrompt('')).toBe('')
  expect(idOf('0f3c.jsonl')).toBe('0f3c')
  expect(idOf('notes.txt')).toBe('')
})

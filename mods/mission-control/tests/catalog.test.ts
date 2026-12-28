import { expect, test } from 'claude-code/testing'

import { clipText, entryOf, frontmatter, installedFolders } from '../hooks/catalog'

test('front matter gives its keys, folded and block values included', () => {
  const { meta, body } = frontmatter(['---', 'name: brainstorming', 'description: >', '  Use before any creative work', '  and planning.', 'tools: Read, Grep', '---', '# Body'].join('\n'))

  expect(meta.name).toBe('brainstorming')
  expect(meta.description).toBe('Use before any creative work and planning.')
  expect(meta.tools).toBe('Read, Grep')
  expect(body).toBe('# Body')
})

test('a file without front matter has no keys and keeps its text', () => {
  expect(frontmatter('# Plain')).toEqual({ meta: {}, body: '# Plain' })
})

test('an entry takes its name from front matter, else from the file name, and joins the plugin name', () => {
  expect(entryOf('---\nname: plan\ndescription: "Make a plan"\n---\n', 'fallback', 'kit', 'p')).toEqual({ id: 'kit:plan', name: 'plan', set: 'kit', description: 'Make a plan', path: 'p' })
  expect(entryOf('no front matter', 'own', '', 'p')?.id).toBe('own')
})

test('the plugins installed give their folders with the plugin name before the @', () => {
  const installed = { plugins: { 'kit@market': [{ installPath: '/cache/kit' }], broken: 'x', 'two@m': [{ installPath: 1 }] } }

  expect(installedFolders(installed)).toEqual([{ set: 'kit', path: '/cache/kit' }])
  expect(installedFolders(null)).toEqual([])
})

test('a long text is cut at its limit', () => {
  expect(clipText('abcdef', 3)).toBe('abc…')
  expect(clipText('abc', 3)).toBe('abc')
})

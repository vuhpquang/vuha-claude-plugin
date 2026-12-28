import { expect, test } from 'claude-code/testing'

import { clipText, entryOf, frontmatter, installedFolders, plain } from '../hooks/catalog'
import { bodyRows } from '../hooks/view'
import { full } from './model'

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

test('a skill goes by its file, an agent by its front matter, each under its plugin', () => {
  const text = '---\nname: plan\ndescription: "Make a plan"\n---\n'
  expect(entryOf(text, 'file', 'kit', 'p', 'agent')).toEqual({ id: 'kit:plan', name: 'plan', set: 'kit', description: 'Make a plan', path: 'p' })
  expect(entryOf(text, 'file', 'kit', 'p', 'skill')?.id).toBe('kit:file')
  expect(entryOf('no front matter', 'own', '', 'p', 'agent')?.id).toBe('own')
})

test('hundreds of skills can all be reached, and an item opens inside its group', () => {
  const base = full()
  const skillCatalog = Array.from({ length: 400 }, (_, at) => ({ id: `big:s${at}`, name: `s${at}`, set: 'big', description: 'Mô tả '.repeat(200), path: `/p/${at}/SKILL.md` }))
  const draw = (open: string) => bodyRows({ ...base, skillCatalog, view: { ...base.view, tab: 'skills', open } }, 100)
  const buttons = (open: string) => draw(open).flat().flatMap(one => (one.action?.kind === 'view' && one.action.patch.open !== undefined ? [one.action.patch.open] : []))
  const groups = buttons('').filter(one => one.startsWith('skill-set:big#'))
  const seen = new Set(groups.flatMap(buttons))
  expect(skillCatalog.every(one => seen.has(`skill:${one.id}`))).toBe(true)
  // Pressing the open item goes back to its group, not to the closed list.
  expect(buttons('skill:big:s70')).toContain('skill-set:big#1')
  expect(draw('skill:big:s70').flat().some(one => one.segs.some(part => part.text.includes('Mô tả')))).toBe(true)
})

test('a file cannot send control characters to the terminal', () => {
  expect(plain('a\u001b[2Jb\r\n\tc')).toBe('a[2Jb\n  c')
})

test('the plugins installed give their folders with the plugin name before the @', () => {
  const installed = { plugins: { 'kit@market': [{ installPath: '/cache/kit' }], broken: 'x', 'two@m': [{ installPath: 1 }] } }

  expect(installedFolders(installed)).toEqual([{ set: 'kit', path: '/cache/kit' }])
  expect(installedFolders(null)).toEqual([])
  expect(installedFolders(installed, { 'kit@market': false })).toEqual([])
  expect(installedFolders(installed, { 'kit@market': true })).toHaveLength(1)
})

test('a long text is cut at its limit', () => {
  expect(clipText('abcdef', 3)).toBe('abc…')
  expect(clipText('abc', 3)).toBe('abc')
})

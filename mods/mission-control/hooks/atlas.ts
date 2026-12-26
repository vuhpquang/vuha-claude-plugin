// The repository as a map: every folder a plot, every file a run of cells in it
// about as long as the file is big. Which cells a file has never depends on the
// session, so a file keeps its place while it lights up.
import type { RecentFile } from '../types'
import { hasControl, width } from './format'

export type AtlasFile = { path: string; size: number }

export const MAX_FILES = 4000

export const TREE = ['ls-tree', '-r', '-l', '-z', 'HEAD']

export const parseTree = (stdout: string): AtlasFile[] =>
  stdout.split('\0').flatMap(row => {
    const match = /^\d+ blob [0-9a-f]+\s+(\d+|-)\t([\s\S]+)$/.exec(row)

    // A name that could steer the terminal is not drawn.
    return match?.[2] === undefined || hasControl(match[2]) ? [] : [{ path: match[2], size: Number(match[1]) || 0 }]
  }).slice(0, MAX_FILES)

// Paths git lists as changed or new; a new folder is listed whole and passed over.
export const changedPaths = (stdout: string): string[] =>
  stdout.split('\n').flatMap(row => {
    const path = row.startsWith('? ') ? row.slice(2) : row.startsWith('1 ') ? row.split(' ').slice(8).join(' ') : row.startsWith('2 ') ? (row.split(' ').slice(9).join(' ').split('\t')[0] ?? '') : ''

    return path === '' || hasControl(path) || path.startsWith('"') || path.endsWith('/') ? [] : [path]
  })

export type Plot = {
  label: string
  x: number
  y: number
  columns: number
  rows: number
  /** Cells of each file in turn, row by row, two to a terminal row. */
  runs: number[]
  names: string[]
}

export type Light = { plot: number; tile: number; isEdit: boolean; at: number }

type Group = { label: string; files: AtlasFile[]; weight: number }

// A big file is not a hundred times a small one to the eye.
const weigh = (file: AtlasFile) => Math.sqrt(Math.max(64, file.size))

const groupOf = (label: string, files: AtlasFile[]): Group => ({ label, files, weight: files.reduce((sum, one) => sum + weigh(one), 0) })

const split = (group: Group): Group[] => {
  const own: AtlasFile[] = []
  const inner = new Map<string, AtlasFile[]>()
  for (const file of group.files) {
    const rest = file.path.slice(group.label.length)
    const at = rest.indexOf('/')
    if (at < 0) own.push(file)
    else {
      const label = group.label + rest.slice(0, at + 1)
      inner.set(label, [...(inner.get(label) ?? []), file])
    }
  }

  return [...(own.length > 0 ? [groupOf(group.label, own)] : []), ...[...inner].map(([label, files]) => groupOf(label, files))]
}

// Opens the heaviest folder again and again until there are plots enough.
export const groupsOf = (files: readonly AtlasFile[], most: number): Group[] => {
  let groups = [groupOf('', [...files])]
  const whole = new Set<string>()
  while (groups.length < most) {
    const next = groups.filter(one => !whole.has(one.label)).sort((a, b) => b.weight - a.weight)[0]
    if (next === undefined) break
    let parts = split(next)
    const room = most - groups.length + 1
    if (parts.length > room && room > 2) {
      // Too many to stand alone: the heaviest do, the rest stay under the folder's name.
      const byWeight = [...parts].sort((a, b) => b.weight - a.weight).filter(one => one.label !== next.label)
      const kept = byWeight.slice(0, room - 1)
      parts = [...kept, groupOf(next.label, next.files.filter(file => !kept.some(one => file.path.startsWith(one.label))))]
    }
    if (parts.length > room || (parts.length === 1 && parts[0]?.label === next.label)) {
      whole.add(next.label)
      continue
    }
    groups = groups.flatMap(one => (one === next ? parts : [one]))
    if (parts.some(one => one.label === next.label)) whole.add(next.label)
  }

  return groups.sort((a, b) => b.weight - a.weight)
}

type Rect = { x: number; y: number; columns: number; rows: number }

// Halves the plots by weight, across the longer side; a row counts as two columns.
const place = (groups: readonly Group[], rect: Rect, out: { group: Group; rect: Rect }[]) => {
  const [first] = groups
  if (first === undefined) return
  if (groups.length === 1) {
    out.push({ group: first, rect })

    return
  }
  const total = groups.reduce((sum, one) => sum + one.weight, 0)
  let count = 1
  let sum = first.weight
  while (count < groups.length - 1 && sum + (groups[count]?.weight ?? 0) / 2 < total / 2) {
    sum += groups[count]?.weight ?? 0
    count += 1
  }
  const isAcross = rect.columns >= rect.rows * 2
  const least = isAcross ? 9 : 2
  const size = isAcross ? rect.columns : rect.rows
  if (size < least * 2) {
    // No room for them all: the heaviest stands for the rest.
    out.push({ group: groupOf(first.label, groups.flatMap(one => one.files)), rect })

    return
  }
  const at = Math.min(size - least, Math.max(least, Math.round((sum / total) * size)))
  place(groups.slice(0, count), isAcross ? { ...rect, columns: at } : { ...rect, rows: at }, out)
  place(groups.slice(count), isAcross ? { ...rect, x: rect.x + at, columns: rect.columns - at } : { ...rect, y: rect.y + at, rows: rect.rows - at }, out)
}

// Cells for each file: one at least while there is one for each, the rest by weight.
export const runsOf = (files: readonly AtlasFile[], cells: number): number[] => {
  if (files.length >= cells) return files.map((_, index) => Math.floor(((index + 1) * cells) / files.length) - Math.floor((index * cells) / files.length))
  const total = files.reduce((sum, one) => sum + weigh(one), 0)
  let used = 0
  let seen = 0

  return files.map(file => {
    seen += weigh(file)
    const until = Math.round((seen / total) * (cells - files.length))
    const own = until - used
    used = until

    return own + 1
  })
}

export const heightOf = (files: number, columns: number) => Math.max(7, Math.min(16, Math.round(columns / 6), 5 + Math.ceil(Math.sqrt(files))))

// Every name on the map passes here, wherever it came from: one that could
// steer the terminal is left out.
export const plotsOf = (all: readonly AtlasFile[], columns: number, rows: number): Plot[] => {
  const files = all.filter(one => !hasControl(one.path))
  if (files.length === 0) return []
  const out: { group: Group; rect: Rect }[] = []
  place(groupsOf(files, Math.max(3, Math.floor((columns * rows) / 90))), { x: 0, y: 0, columns, rows }, out)

  return out.map(({ group, rect }) => {
    const sorted = [...group.files].sort((a, b) => (a.path < b.path ? -1 : 1))
    // One column stays empty between plots, one row holds the folder's name.
    const inner = rect.columns - 1

    return {
      label: group.label === '' ? './' : group.label,
      ...rect,
      columns: inner,
      runs: runsOf(sorted, inner * (rect.rows - 1) * 2),
      names: sorted.map(one => one.path),
    }
  })
}

// Keeps the end of a folder's name, which tells it from its neighbours.
export const labelOf = (label: string, columns: number) => {
  const parts = label.split('/').filter(Boolean)
  for (let from = 0; from < parts.length; from += 1) {
    const text = `${from === 0 ? '' : '…/'}${parts.slice(from).join('/')}/`
    if (width(text) <= columns) return text
  }

  return label === './' ? './' : `${[...(parts.at(-1) ?? '')].slice(0, Math.max(0, columns - 1)).join('')}…`
}

export const relativeTo = (root: string, path: string) => (path.startsWith(`${root}/`) ? path.slice(root.length + 1) : '')

export const lightsOf = (plots: readonly Plot[], files: readonly RecentFile[], root: string): Light[] => {
  const at = new Map(plots.flatMap((plot, index) => plot.names.map((name, tile) => [name, { plot: index, tile }] as const)))

  return files.flatMap(one => {
    const place = one.root === root ? at.get(relativeTo(root, one.path)) : undefined

    return place === undefined ? [] : [{ ...place, isEdit: one.isEdit, at: one.at }]
  })
}

// What is sent to the map is held to a size by the engine. Where all the names
// are too much, only the files touched keep theirs; the rest show their folder.
export const named = (plots: readonly Plot[], lights: readonly Light[], most = 40000): Plot[] => {
  if (plots.reduce((sum, plot) => sum + plot.names.reduce((all, one) => all + one.length + 3, 0), 0) <= most) return [...plots]
  const lit = new Set(lights.map(one => `${one.plot}:${one.tile}`))

  return plots.map((plot, index) => ({ ...plot, names: plot.names.map((name, tile) => (lit.has(`${index}:${tile}`) ? name : '')) }))
}

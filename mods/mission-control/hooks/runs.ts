import type { Run, RunKind } from '../types'

export const RUNS_KEY = 'runs'

export const isRun = (value: unknown): value is Run => {
  const one = value as Partial<Run> | null

  return typeof one === 'object' && one !== null && typeof one.kind === 'string' && typeof one.name === 'string' && typeof one.ms === 'number' && typeof one.at === 'number'
}

export const readRuns = (value: unknown): Run[] => (Array.isArray(value) ? value.filter(isRun) : [])

export const addRuns = (runs: readonly Run[], added: readonly Run[]): Run[] => [...runs, ...added].slice(-400)

export type RunSummary = { kind: RunKind; name: string; last: number; at: number; average: number; count: number; percent: number | null }

const mean = (list: readonly number[]) => (list.length === 0 ? 0 : list.reduce((sum, one) => sum + one, 0) / list.length)

// The average leaves the newest run out, so the difference compares it with the ones before.
export const summarize = (runs: readonly Run[]): RunSummary[] => {
  const groups = new Map<string, Run[]>()
  for (const run of runs) groups.set(`${run.kind}:${run.name}`, [...(groups.get(`${run.kind}:${run.name}`) ?? []), run])

  return [...groups.values()]
    .flatMap(group => {
      const last = group.at(-1)
      if (last === undefined) return []
      const before = mean(group.slice(0, -1).map(one => one.ms))

      return [
        {
          kind: last.kind,
          name: last.name,
          last: last.ms,
          at: last.at,
          average: before || last.ms,
          count: group.length,
          percent: before > 0 ? Math.round(((last.ms - before) / before) * 100) : null,
        },
      ]
    })
    .sort((a, b) => b.at - a.at)
}

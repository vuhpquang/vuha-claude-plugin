import type { SessionUsage } from 'claude-code'

import type { ContextRow, RateWindow, Usage } from '../types'
import { clip } from './format'
import type { Tone } from './format'

export const LEVELS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max']

const levelIn = (from: unknown) => {
  const level = (from as { effortLevel?: unknown } | null | undefined)?.effortLevel

  return typeof level === 'string' && LEVELS.includes(level) ? level : null
}

// What /effort answers names the level it set, one for this session alone too.
export const effortSet = (answer: string) => LEVELS.find(one => new RegExp(`\\bto ${one}\\b`).test(answer)) ?? null

// The level the settings ask for: the model's own, which /effort saves, else the one for all.
export const effortIn = (settings: unknown, model: string) => {
  const own = (settings as { modelSettings?: Record<string, unknown> } | null)?.modelSettings?.[model.replace(/\[.*\]$/, '')]

  return levelIn(own) ?? levelIn(settings)
}

const WINDOWS: Record<string, string> = { five_hour: '5h', seven_day: '7d' }

export const windowLabel = ({ kind, percentUsed }: RateWindow) => `${WINDOWS[kind] ?? kind} ${Math.round(percentUsed)}%`

// `claude-opus-5-6` as people say it; any other id as it is.
export const modelName = (id: string) => {
  const found = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id)
  if (found === null) return clip(id, 24)
  const [, family = '', major = '', minor] = found

  return `${family.slice(0, 1).toUpperCase()}${family.slice(1)} ${major}${minor === undefined ? '' : `.${minor}`}`
}

// The context window and the rate limits alike.
export const toneOf = (percent: number): Tone => (percent >= 80 ? 'bad' : percent >= 50 ? 'warn' : 'ok')

// The breakdown is the engine's estimate; without one the last response's own count stands.
export const usageOf = ({ startedAt, context, rateLimits, cost }: SessionUsage, model: string): Usage => {
  const { breakdown } = context

  return {
    model: breakdown?.modelLabel ?? model,
    totalTokens: breakdown?.totalTokens ?? context.tokens ?? 0,
    maxTokens: breakdown?.rawMaxTokens ?? context.window,
    percentage: breakdown?.percentage ?? context.percent ?? 0,
    compactsAt: breakdown?.isAutoCompactEnabled === true ? (breakdown.autoCompactThreshold ?? null) : null,
    rows: (breakdown?.categories ?? []).flatMap(({ name, tokens, color, kind }): ContextRow[] => (kind === 'deferred' ? [] : [{ name, tokens, color, kind }])),
    costUsd: cost?.usd ?? null,
    rateLimits: rateLimits.map(({ kind, percentUsed, resetsAt }) => {
      const at = Date.parse(resetsAt ?? '')

      return Number.isNaN(at) ? { kind, percentUsed } : { kind, percentUsed, resetsAt: at }
    }),
    startedAt,
  }
}

// Each category's cells of a bar `columns` wide, exactly filled: one that holds
// anything gets a cell, and what rounding adds or leaves is the largest one's.
export const cellsOf = (rows: readonly ContextRow[], most: number, columns: number) => {
  const cells = rows.filter(one => one.tokens > 0).map(row => ({ row, count: Math.max(1, Math.round((row.tokens / Math.max(1, most)) * columns)) }))
  for (let over = cells.reduce((sum, one) => sum + one.count, 0) - columns; over !== 0; ) {
    const largest = cells.reduce<(typeof cells)[number] | null>((best, one) => (best === null || one.count > best.count ? one : best), null)
    if (largest === null) break
    const next = Math.max(1, largest.count - over)
    if (next === largest.count) break
    over -= largest.count - next
    largest.count = next
  }

  return cells
}

export type ContextRow = {
  name: string
  tokens: number
  color: string
  kind: 'used' | 'free' | 'buffer'
}

export type RateWindow = { kind: string; percentUsed: number }

export type ContextSnapshot = {
  totalTokens: number
  maxTokens: number
  percentage: number
  compactsAt: number | null
  rows: ContextRow[]
  model: string
  project: string
  costUsd: number | null
  rateLimits: RateWindow[]
  startedAt: number
}

declare module 'claude-code' {
  interface PluginState {
    /** `isShown` is null until the person uses /context-bar: the option decides. */
    'context-bar': { snapshot: ContextSnapshot | null; isShown: boolean | null }
  }
}

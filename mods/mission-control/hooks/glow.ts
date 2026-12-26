// The colour of every cell of the map at one moment.
import type { Light, Plot } from './atlas'

export type Dot = { x: number; y: number; plot: number; tile: number }

type Chart = { plots: readonly Plot[]; lights: readonly Light[]; columns: number; rows: number; isLive: boolean }
type Rgb = readonly [number, number, number]

const COOL_MS = 45000
const RING_MS = 1600
const SHADES: readonly Rgb[] = [[47, 49, 66], [56, 59, 80], [66, 69, 94]]
const EDIT: Rgb = [255, 121, 198]
const READ: Rgb = [139, 233, 253]
const WHITE: Rgb = [255, 255, 255]

const mix = (a: Rgb, b: Rgb, part: number): Rgb => [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part, a[2] + (b[2] - a[2]) * part]

// Eight steps to a channel's 32: neighbours that differ by a hair share a colour.
const hex = (color: Rgb) => `#${color.map(one => Math.min(255, Math.round(one / 6) * 6).toString(16).padStart(2, '0')).join('')}`

export const dotsOf = (plots: readonly Plot[], columns: number, rows: number): Dot[] => {
  const out: Dot[] = []
  plots.forEach((plot, index) => {
    let at = 0
    plot.runs.forEach((cells, tile) => {
      for (let one = 0; one < cells; one += 1, at += 1) {
        const x = plot.x + (at % plot.columns)
        const y = (plot.y + 1) * 2 + Math.floor(at / plot.columns)
        if (x < columns && y < rows * 2) out.push({ x, y, plot: index, tile })
      }
    })
  })

  return out
}

export const fileAt = (dots: readonly Dot[], { plots }: { plots: readonly Plot[] }, x: number, y: number): string | null => {
  const dot = dots.find(one => one.x === Math.floor(x) && Math.floor(one.y / 2) === Math.floor(y))

  return dot === undefined ? null : (plots[dot.plot]?.names[dot.tile] || (plots[dot.plot]?.label ?? null))
}

// Nothing left to change on the map: no work, and every flare cooled down.
export const isResting = (lights: readonly Light[], isLive: boolean, now: number) => !isLive && lights.every(one => now - one.at > COOL_MS)

export const colorsAt = (dots: readonly Dot[], map: Chart, now: number, isStill: boolean): string[][] => {
  const grid = Array.from({ length: map.rows * 2 }, () => Array.from({ length: map.columns }, () => ''))
  const lit = new Map(map.lights.map(one => [`${one.plot}:${one.tile}`, one]))
  const latest = [...map.lights].sort((a, b) => b.at - a.at)[0]
  // Rings start at the middle of the file touched.
  const rings = isStill
    ? []
    : map.lights
        .filter(one => now - one.at < RING_MS)
        .map(one => {
          const own = dots.filter(dot => dot.plot === one.plot && dot.tile === one.tile)
          const middle = own[Math.floor(own.length / 2)]

          return { x: middle?.x ?? 0, y: middle?.y ?? 0, radius: ((now - one.at) / RING_MS) * 26, fade: 1 - (now - one.at) / RING_MS, color: one.isEdit ? EDIT : READ }
        })
  const span = map.columns + map.rows * 2 + 30
  const band = map.isLive && !isStill ? (now / 45) % span : -100

  for (const dot of dots) {
    const light = lit.get(`${dot.plot}:${dot.tile}`)
    let color: Rgb = SHADES[dot.tile % SHADES.length] ?? [47, 49, 66]
    if (light !== undefined) {
      const age = Math.max(0, now - light.at)
      const heat = 0.42 + 0.58 * Math.max(0, 1 - age / COOL_MS)
      color = mix(color, light.isEdit ? EDIT : READ, heat)
      // The file at hand breathes.
      if (!isStill && light === latest && map.isLive) color = mix(color, WHITE, 0.28 + 0.28 * Math.sin(now / 170))
    }
    for (const ring of rings) {
      const far = Math.abs(Math.hypot(dot.x - ring.x, dot.y - ring.y) - ring.radius)
      if (far < 1.6) color = mix(color, ring.color, 0.75 * ring.fade * (1 - far / 1.6) + 0.1 * ring.fade)
    }
    const behind = band - (dot.x + dot.y)
    if (behind >= 0 && behind < 9) color = mix(color, [150, 140, 220], 0.32 * (1 - behind / 9))
    const row = grid[dot.y]
    if (row !== undefined) row[dot.x] = hex(color)
  }

  return grid
}

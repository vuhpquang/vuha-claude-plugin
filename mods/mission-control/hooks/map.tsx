// The map of the repository, alive: a file read or edited flares, sends a ring
// out over its neighbours and cools down to a tint that stays. A slow band of
// light crosses the map while Claude works. Point at a cell for its file.
import type { ClientModule } from 'claude-code'
import { labelOf } from './atlas'
import type { Light, Plot } from './atlas'
import { colorsAt, dotsOf, fileAt, isResting } from './glow'
import type { Dot } from './glow'

type Props = { plots: Plot[]; lights: Light[]; columns: number; rows: number; isLive: boolean }
type Ref = { props: Props; dots: Dot[]; key: string; hover: { x: number; y: number } | null; wasResting: boolean }
type State = { ref: Ref; tick: number }

const STEP_MS = 125

const CodeMap: ClientModule<Props, State> = (props, surface) => {
  const { Box, Text } = surface.elements
  const key = `${props.columns}x${props.rows}:${props.plots.map(one => `${one.label}${one.names.length}`).join()}`
  const ref: Ref = surface.state?.ref ?? { props, dots: [], key: '', hover: null, wasResting: false }
  ref.props = props
  if (ref.key !== key) {
    ref.key = key
    ref.dots = dotsOf(props.plots, props.columns, props.rows)
  }
  if (surface.state === undefined) {
    surface.setState({ ref, tick: 0 })
    surface.every(STEP_MS, () => {
      // At rest one last frame is drawn, then none.
      const isStill = !surface.isWindowFocused || isResting(ref.props.lights, ref.props.isLive, Date.now())
      if (isStill && ref.wasResting) return
      ref.wasResting = isStill
      surface.setState({ ref, tick: Date.now() })
    })
    surface.onPointer(event => {
      ref.hover = event.type === 'leave' ? null : { x: event.x, y: event.y }
      surface.setState({ ref, tick: Date.now() })
    })
  }

  const now = Date.now()
  const grid = colorsAt(ref.dots, props, now, surface.isMotionReduced)
  const latest = [...props.lights].sort((a, b) => b.at - a.at)[0]
  const pointed = ref.hover === null ? null : fileAt(ref.dots, props, ref.hover.x, ref.hover.y)
  const name = pointed ?? (latest === undefined ? '' : (props.plots[latest.plot]?.names[latest.tile] ?? ''))
  const isFresh = pointed === null && latest !== undefined && now - latest.at < 8000
  const word = pointed !== null ? '' : latest === undefined ? 'Chưa đụng file nào' : latest.isEdit ? (isFresh ? '● đang sửa ' : '● vừa sửa ') : isFresh ? '● đang đọc ' : '● vừa đọc '
  const tone = latest?.isEdit === true ? '#ff79c6' : '#8be9fd'
  const room = Math.max(8, props.columns - word.length - 14)
  const shown = name.length > room ? `…${name.slice(name.length - room + 1)}` : name

  return (
    <Box flexDirection="column" width={props.columns} height={props.rows + 1}>
      {Array.from({ length: props.rows }, (_, y) => {
        const row = []
        let x = 0
        while (x < props.columns) {
          const plot = props.plots.find(one => one.y === y && one.x === x)
          if (plot !== undefined) {
            const index = props.plots.indexOf(plot)
            const own = props.lights.filter(one => one.plot === index)
            const isHot = own.some(one => now - one.at < 8000)
            const label = labelOf(plot.label, plot.columns)
            row.push(<Text bold={isHot} color={isHot ? tone : own.length > 0 ? '#c9b3f5' : '#8b90ad'}>{label.padEnd(plot.columns)}</Text>)
            x += plot.columns
            continue
          }
          const top = grid[y * 2]?.[x] ?? ''
          const bottom = grid[y * 2 + 1]?.[x] ?? ''
          let end = x + 1
          while (end < props.columns && grid[y * 2]?.[end] === top && grid[y * 2 + 1]?.[end] === bottom && !props.plots.some(one => one.y === y && one.x === end)) end += 1
          row.push(top === '' ? <Text>{' '.repeat(end - x)}</Text> : <Text color={top} backgroundColor={bottom}>{'▀'.repeat(end - x)}</Text>)
          x = end
        }

        return <Box flexDirection="row" height={1}>{row}</Box>
      })}
      <Box flexDirection="row" height={1} justifyContent="space-between">
        <Text wrap="truncate-end"><Text color={tone} bold>{word}</Text><Text>{shown}</Text></Text>
        <Text><Text color="#ff79c6">■</Text><Text dimColor> sửa </Text><Text color="#8be9fd">■</Text><Text dimColor> đọc</Text></Text>
      </Box>
    </Box>
  )
}

export default CodeMap

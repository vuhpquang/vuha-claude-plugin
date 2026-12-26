// One row that moves. It redraws itself on the surface's clock; the pane does not.
import type { ClientModule } from 'claude-code'
import type { Seg } from './format'
import { frameOf, STEP_MS } from './motion'

export type Painted = Seg & { paint: { color?: string; backgroundColor?: string } }

type Props = { segs: Painted[]; lit: string }

const Moving: ClientModule<Props, number> = (props, surface) => {
  const { Box, Text } = surface.elements
  if (surface.state === undefined) {
    surface.setState(0)
    surface.every(STEP_MS, () => surface.setState(Math.floor(Date.now() / STEP_MS)))
  }
  const segs = surface.isMotionReduced ? props.segs : (frameOf(props.segs, surface.state ?? 0) as Painted[])

  return (
    <Box flexDirection="row" height={1}>
      <Text wrap="truncate-end">
        {segs.map(one => (
          <Text {...one.paint} {...(one.isLit === true ? { color: props.lit } : {})} dimColor={one.tone === 'dim' && one.isLit !== true} bold={one.isBold ?? false}>{one.text}</Text>
        ))}
      </Text>
    </Box>
  )
}

export default Moving

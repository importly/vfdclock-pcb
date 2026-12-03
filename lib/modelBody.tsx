// A padless footprint: a 3D model or a collision body with no copper, never in the BOM or the
// placement file. Each use is a part with its own ref; its `model` and `height` are part options,
// and a model file resolves from the file that writes the `model` literal.
// `fab` draws a box on F.Fab, x y its top-left corner in the footprint frame.
import { defineFootprint, type FootprintProps } from '@pcbjs/core'

type Box = { x: number; y: number; w: number; h: number }
const factories = new Map<string, ReturnType<typeof make>>()

function make(id: string, fab?: Box) {
  return defineFootprint(function ModelBody({ children, ...rest }: FootprintProps) {
    return (
      <footprint id={id} bom={false} pos={false} {...rest}>
        {fab && <rect layer="F.Fab" x={fab.x} y={fab.y} w={fab.w} h={fab.h} />}
        {children}
      </footprint>
    )
  }, { pins: [], prefix: 'X' })
}

/** The padless footprint factory for `id`, one per id and box. */
export function modelBody(id: string, fab?: Box) {
  const key = fab ? `${id} ${fab.x} ${fab.y} ${fab.w} ${fab.h}` : id
  let f = factories.get(key)
  if (!f) factories.set(key, (f = make(id, fab)))
  return f
}

/** A w x h box centred on the origin. */
export const centred = (w: number, h: number): Box => ({ x: -w / 2, y: -h / 2, w, h })

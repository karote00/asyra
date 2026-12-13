import { filmGeometry } from './film-geometry'
import {
  readSpatialShape,
  type SpatialVector,
  type SpatialShape
} from '../engine/spatial-contract'
import type { SpatialFrame } from './spatial-layer'
import type { Inspection } from '../analysis/pattern/sample'
import { probeIndex } from '../analysis/pattern/material'
import { optics } from '../analysis/lithography/model'
export type Mesh = SpatialFrame['meshes'][number]
export const colors = {
  resist: 0xe8ac58,
  exposed: 0xf07540,
  oxide: 0x70cad2,
  silicon: 0x425677,
  bath: 0x579fdf,
  solvent: 0xa78bfa,
  headA: 0x919fff,
  headB: 0xffc575
}

export const emitterId = (index: number) => 'pattern:head-' + index

export const surface = (detail: Inspection) =>
  detail.source.substrate.oxideNm / 1000 + optics.thickness

export function mesh(
  id: string,
  shape: SpatialShape,
  position: SpatialVector,
  color: number,
  opacity = 1,
  angle = 0,
  selectable = false
): Mesh {
  return {
    id,
    visible: true,
    descriptor: {
      kind: 'mesh',
      shape: readSpatialShape(shape),
      position,
      color,
      opacity,
      selectable,
      wireframe: false,
      rotation: [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)]
    }
  }
}

export function box(
  id: string,
  size: SpatialVector,
  position: SpatialVector,
  color: number,
  opacity = 1,
  angle = 0,
  pick = false
) {
  return mesh(id, { kind: 'box', size }, position, color, opacity, angle, pick)
}

export function film(
  id: string,
  detail: Inspection,
  rows: number,
  base: number,
  heights: Float64Array,
  shade: (i: number) => number,
  opacity = 1,
  bottom?: Float64Array,
  overhangOpacity = opacity
) {
  const { supported, suspended } = filmGeometry(
    detail.layout,
    rows,
    base,
    heights,
    shade,
    bottom
  )
  const result: Mesh[] = []

  for (const [color, data] of supported) {
    result.push(
      mesh(
        id + '-' + color,
        { kind: 'triangles', ...data },
        [0, 0, 0],
        color,
        opacity
      )
    )
  }

  for (const [color, data] of suspended) {
    result.push(
      mesh(
        id + '-overhang-' + color,
        { kind: 'triangles', ...data },
        [0, 0, 0],
        color,
        overhangOpacity
      )
    )
  }

  return result
}

export function visibleRows({ layout, source }: Inspection, cut: boolean) {
  return cut
    ? Math.floor(probeIndex(layout, source.probe) / layout.columns) + 1
    : layout.rows
}

import { readSpatialDescriptor } from '@asyra/preset/spatial-contract'
import { ellipticLoft } from './loft.js'
import {
  taperedPrism,
  roundMember,
  wallWithOpenings,
  type SolidMesh
} from './solids.js'
import type { Geometry, Member } from '../domain/member.js'

export const ModelLimits = Object.freeze({
  members: 10000,
  triangles: 2000000,
  documentCharacters: 20000000
})

export interface PreparedMember {
  readonly member: Member
  readonly geometryKey: string
  readonly shape: SolidMesh
}

/** One owner for shape work. A receipt is local to its document/session. */
export class GeometryPreparation {
  builds = 0

  prepare(member: Member, previous?: PreparedMember): PreparedMember {
    const geometryKey = JSON.stringify(member.geometry, (_key, value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, value[key]])
          )
        : value
    )

    if (previous?.geometryKey === geometryKey) {
      return Object.freeze({ member, geometryKey, shape: previous.shape })
    }

    const shape = this.build(member.geometry)

    this.builds++
    // Admission happens before a command can mutate canonical data.
    const descriptor = readSpatialDescriptor({
      kind: 'mesh',
      shape,
      position: member.position,
      rotation: member.rotation,
      color: member.color,
      opacity: 1,
      wireframe: false,
      selectable: true
    })

    if (
      descriptor.kind !== 'mesh' ||
      descriptor.shape.kind !== 'triangles' ||
      !descriptor.shape.normals
    ) {
      throw new Error('Expected an admitted solid with normals')
    }

    return Object.freeze({
      member,
      geometryKey,
      shape: descriptor.shape as SolidMesh
    })
  }

  private build(g: Geometry): SolidMesh {
    switch (g.kind) {
      case 'prism':
        return taperedPrism(g.width, g.depth, g.height, g.topWidth, g.topDepth)
      case 'round':
        return roundMember(g.radius, g.height, g.tolerance, g.topRadius)
      case 'wall':
        return wallWithOpenings(g.width, g.height, g.thickness, g.openings).mesh
      case 'loft':
        return ellipticLoft(g)
    }
  }
}

export function assertModelBudget(members: Iterable<PreparedMember>): void {
  let count = 0,
    triangles = 0

  for (const member of members) {
    count++
    triangles += member.shape.indices.length / 3
    if (count > ModelLimits.members || triangles > ModelLimits.triangles) {
      throw new Error('Model exceeds 10000 members or 2000000 triangles')
    }
  }
}

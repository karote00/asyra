import { iSection } from './i-section.js'
import {
  deformSolid,
  deformationAmplification,
  isIdentityDeformation,
  IdentityDeformation
} from './affine.js'
import { profileLoft } from './profile-loft.js'
import { notchedPrism } from './notched-prism.js'
import { annularMember } from './ring.js'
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

  deformations = 0

  private readonly shapes = new Map<
    string,
    { shape: SolidMesh; bytes: number }
  >()

  private bytes = 0

  private disposed = false

  constructor(private readonly maxRetainedBytes = 32 * 1024 * 1024) {
    if (!Number.isSafeInteger(maxRetainedBytes) || maxRetainedBytes < 0) {
      throw new Error('Invalid geometry retention budget')
    }
  }

  get retainedBytes(): number {
    return this.bytes
  }

  dispose(): void {
    this.disposed = true
    this.shapes.clear()
    this.bytes = 0
  }

  prepare(member: Member, previous?: PreparedMember): PreparedMember {
    if (this.disposed) {
      throw new Error('Geometry preparation is disposed')
    }

    const geometryKey = JSON.stringify(
      [member.geometry, member.deformation],
      (_key, value) =>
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

    const retained = this.shapes.get(geometryKey)

    if (retained) {
      this.shapes.delete(geometryKey)
      this.shapes.set(geometryKey, retained)

      return Object.freeze({ member, geometryKey, shape: retained.shape })
    }

    let shape: SolidMesh

    if (isIdentityDeformation(member.deformation)) {
      shape = this.build(member.geometry)
      this.builds++
    } else {
      const amplification = deformationAmplification(member.deformation)
      const geometry =
        'tolerance' in member.geometry
          ? {
              ...member.geometry,
              tolerance: member.geometry.tolerance / amplification
            }
          : member.geometry
      const source = this.prepare({
        ...member,
        geometry,
        deformation: IdentityDeformation
      })

      shape = deformSolid(source.shape, member.deformation)
      this.deformations++
    }

    // Admission happens before a command can mutate canonical data.
    const descriptor = readSpatialDescriptor({
      kind: 'mesh',
      shape,
      position: member.position,
      rotation: member.rotation,
      color: parseInt(member.fill.color.slice(1), 16),
      opacity: member.fill.opacity,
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

    const admitted = descriptor.shape as SolidMesh
    const bytes =
      (admitted.positions.length +
        admitted.normals.length +
        admitted.indices.length) *
        8 +
      geometryKey.length * 2

    if (bytes <= this.maxRetainedBytes) {
      while (this.bytes + bytes > this.maxRetainedBytes) {
        const oldest = this.shapes.entries().next().value

        if (!oldest) {
          break
        }

        this.shapes.delete(oldest[0])
        this.bytes -= oldest[1].bytes
      }

      this.shapes.set(geometryKey, { shape: admitted, bytes })
      this.bytes += bytes
    }

    return Object.freeze({ member, geometryKey, shape: admitted })
  }

  private build(g: Geometry): SolidMesh {
    switch (g.kind) {
      case 'i-section':
        return iSection(g)
      case 'notched-prism':
        return notchedPrism(
          g.width,
          g.depth,
          g.height,
          g.topWidth,
          g.topDepth,
          g.cornerRatio
        )
      case 'prism':
        return taperedPrism(g.width, g.depth, g.height, g.topWidth, g.topDepth)
      case 'skew-prism':
        return taperedPrism(
          g.width,
          g.depth,
          g.height,
          g.topWidth,
          g.topDepth,
          g.offsetX,
          g.offsetZ,
          g.sectionInset
        )
      case 'ring':
        return annularMember(g.radius, g.innerRadius, g.height, g.tolerance)
      case 'round':
        return roundMember(g.radius, g.height, g.tolerance, g.topRadius)
      case 'wall':
        return wallWithOpenings(g.width, g.height, g.thickness, g.openings).mesh
      case 'profile-loft':
        return profileLoft(g)
      case 'loft':
        return ellipticLoft(g)
    }
  }
}

export function assertModelSize(count: number, triangles: number): void {
  if (count > ModelLimits.members || triangles > ModelLimits.triangles) {
    throw new Error('Model exceeds 10000 members or 2000000 triangles')
  }
}

export function assertModelBudget(members: Iterable<PreparedMember>): void {
  let count = 0,
    triangles = 0

  for (const member of members) {
    count++
    triangles += member.shape.indices.length / 3
    assertModelSize(count, triangles)
  }
}

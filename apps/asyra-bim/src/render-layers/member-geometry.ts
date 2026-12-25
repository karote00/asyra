import type { GroupExtents } from './position-extents.js'
import type { MemberCoordinates } from '../domain/member-properties.js'
import { fillValue, type FillFields } from '../domain/fill.js'
import type { Core } from '@asyra/core'
import type { RenderGraphics } from '@asyra/render'
import {
  SpatialBoundsOwner,
  type SpatialBounds,
  type SpatialMesh
} from '@asyra/preset/spatial'
import {
  GeometryPreparation,
  type PreparedMember
} from '../geometry/prepare.js'
import { renderScale } from '../geometry/scale.js'
import type { Member } from '../domain/member.js'
import { HierarchyProjection } from '../derived-state/hierarchy.js'

type ShapeInput = Pick<Member, 'geometry' | 'scale'>

interface GraphicGeometry extends PreparedMember {
  readonly id: string
  readonly bounds: SpatialBounds
  readonly descriptor: SpatialMesh
  readonly shapeInput: PreparedMember<ShapeInput>
  readonly linearBounds: SpatialBounds
}

// The scene element owns every field. No position or other computed value is
// copied into an App row. Reading one property touches only that property.
function memberFields(core: Core, id: string): Member {
  const element = core.getPresetDependencies().sceneTree.getElementById(id)

  if (!element) {
    throw new Error('Missing scene member')
  }

  const fields = element.computed as unknown as {
    get<K extends keyof (Member & MemberCoordinates & FillFields)>(
      field: K
    ): (Member & MemberCoordinates & FillFields)[K]
  }

  return {
    get name() {
      return element.get('name')
    },

    get position() {
      return [fields.get('x'), fields.get('y'), fields.get('z')] as const
    },

    get rotation() {
      return fields.get('rotation')
    },

    get scale() {
      return fields.get('scale')
    },

    get geometry() {
      return fields.get('geometry')
    },

    get fill() {
      return fillValue(fields.get('fillColor'), fields.get('fillOpacity'))
    },

    get role() {
      return fields.get('role')
    }
  }
}

function translate(
  bounds: SpatialBounds,
  [x, y, z]: Member['position']
): SpatialBounds {
  const { min, max } = bounds

  return {
    min: [min[0] + x, min[1] + y, min[2] + z],
    max: [max[0] + x, max[1] + y, max[2] + z]
  }
}

/** Geometry belongs to its live Render graphic. The scene hierarchy supplies
 * iteration and Render supplies ID lookup. Movement never writes this index. */
export class MemberGeometry {
  readonly preparation = new GeometryPreparation()

  readonly hierarchy: HierarchyProjection

  readonly rows: {
    get(id: string): GraphicGeometry | undefined
    has(id: string): boolean
    readonly size: number
    keys(): IterableIterator<string>
    values(): IterableIterator<GraphicGeometry>
    [Symbol.iterator](): IterableIterator<[string, GraphicGeometry]>
  }

  private graphics = new WeakMap<RenderGraphics, GraphicGeometry>()

  private readonly extents = new SpatialBoundsOwner()

  private readonly groupBounds = new Map<
    string,
    { members: readonly string[]; bounds: SpatialBounds | null }
  >()

  invalidateBounds(id: string) {
    if (!this.groupBounds.size) {
      return
    }

    let current = this.hierarchy.rows.get(id)?.parentId

    while (current) {
      this.groupBounds.delete(current)
      current = this.hierarchy.rows.get(current)?.parentId
    }
  }

  invalidatePositions(graphics: readonly RenderGraphics[]) {
    if (!this.groupBounds.size) {
      return
    }

    for (const graphic of graphics) {
      this.invalidateBounds(graphic.label)
      if (!this.groupBounds.size) {
        break
      }
    }
  }

  groupExtents?: ReadonlyMap<string, GroupExtents>

  triangleCount = 0

  constructor(private readonly core: Core) {
    this.hierarchy = new HierarchyProjection(core)

    const members = () => this.hierarchy.members

    let render: ReturnType<Core['getPresetDependencies']>['render'] | undefined

    const lookup = (id: string) => {
      render ??= core.getPresetDependencies().render
      const graphic = render.getElementById(id)

      return graphic && this.graphics.get(graphic as RenderGraphics)
    }

    this.rows = {
      get: lookup,

      has: (id) => this.hierarchy.rows.get(id)?.group === false,

      get size() {
        return members().length
      },

      keys: () => members().values(),

      *values() {
        for (const id of members()) {
          const entry = lookup(id)

          if (entry) {
            yield entry
          }
        }
      },

      *[Symbol.iterator]() {
        for (const entry of this.values()) {
          yield [entry.id, entry]
        }
      }
    }
    this.hierarchy.listeners.add((ids, structure) => {
      if (!structure) {
        return
      }

      this.groupBounds.clear()
      this.groupExtents = undefined
      for (const id of ids) {
        if (this.hierarchy.rows.has(id)) {
          continue
        }

        const previous = lookup(id)

        if (previous) {
          this.triangleCount -= previous.shape.indices.length / 3
        }
      }
    })
  }

  private localBounds(
    shape: SpatialMesh['shape'],
    scale: Member['scale'],
    rotation: Member['rotation']
  ) {
    const bounds = this.extents.measure([
      {
        kind: 'mesh',
        shape,
        position: [0, 0, 0],
        rotation,
        scale: renderScale(scale),
        color: 0,
        opacity: 1,
        wireframe: false,
        selectable: true
      }
    ])

    if (!bounds) {
      throw new Error('Missing member bounds')
    }

    return bounds
  }

  /** Rotation changes extents, never the tessellation or signed scale. */
  rotateGraphic(graphic: RenderGraphics, rotation: Member['rotation']) {
    const row = this.graphics.get(graphic)

    if (!row) {
      throw new Error('Expected a prepared member graphic')
    }

    this.invalidateBounds(row.id)
    const linearBounds = this.localBounds(
      row.shape,
      row.shapeInput.member.scale,
      rotation
    )

    Object.assign(row, { linearBounds })
  }

  /** Initial admission or a geometry-affecting field. Never called on translation. */
  prepareGraphic(
    graphic: RenderGraphics,
    id: string,
    change?:
      | { key: 'scale'; value: Member['scale'] }
      | { key: 'geometry'; value: Member['geometry'] }
  ) {
    this.invalidateBounds(id)
    const old = this.graphics.get(graphic)
    const member = old?.member ?? memberFields(this.core, id)
    const geometry = change?.key === 'geometry' ? change.value : member.geometry
    const scale = change?.key === 'scale' ? change.value : member.scale
    const rotation = member.rotation
    const previous = old?.shapeInput
    const receipt =
      previous &&
      previous.member.geometry === geometry &&
      previous.member.scale === scale
        ? previous
        : this.preparation.prepare({ geometry, scale }, previous)
    const linearBounds = this.localBounds(receipt.shape, scale, rotation)
    const shapeChanged = receipt.shape !== previous?.shape

    if (shapeChanged) {
      this.triangleCount +=
        (receipt.shape.indices.length - (previous?.shape.indices.length ?? 0)) /
        3
    }

    if (old) {
      Object.assign(old, { shapeInput: receipt, linearBounds })
    } else {
      this.graphics.set(graphic, {
        id,
        member,
        shapeInput: receipt,
        linearBounds,

        get geometryKey() {
          return this.shapeInput.geometryKey
        },

        get shape() {
          return this.shapeInput.shape
        },

        get bounds() {
          return translate(this.linearBounds, member.position)
        },

        get descriptor(): SpatialMesh {
          return {
            kind: 'mesh',
            shape: this.shape,
            position: member.position,
            rotation: member.rotation,
            scale: renderScale(member.scale),
            color: parseInt(member.fill.color.slice(1), 16),
            opacity: member.fill.opacity,
            wireframe: false,
            selectable: true
          }
        }
      })
    }

    return { shape: receipt.shape, shapeChanged }
  }

  readObjectExtents(id: string, member: ShapeInput): number[] {
    const row = this.rows.get(id)

    if (!row) {
      return []
    }

    if (member.geometry.kind === 'round') {
      const radius = Math.max(member.geometry.radius, member.geometry.topRadius)

      return [
        2 * radius * Math.abs(member.scale[0]),
        member.geometry.height * Math.abs(member.scale[1]),
        2 * radius * Math.abs(member.scale[2])
      ]
    }

    const shape = this.preparation.prepare(member, row.shapeInput).shape
    const bounds = this.localBounds(shape, member.scale, [0, 0, 0, 1])

    return bounds.max.map((value, axis) => value - bounds.min[axis])
  }

  linearBoundsFor(graphic: RenderGraphics) {
    return this.graphics.get(graphic)?.linearBounds
  }

  readBounds(target: string | Iterable<string>): SpatialBounds | null {
    if (typeof target === 'string') {
      const row = this.rows.get(target)

      if (row) {
        return row.bounds
      }

      const members = this.hierarchy.rows.get(target)?.members

      if (!members) {
        return null
      }

      const entry = this.groupBounds.get(target)

      if (entry?.members === members) {
        return entry.bounds
      }

      const bounds = this.readBounds(members)

      this.groupBounds.set(target, { members, bounds })

      return bounds
    }

    const min: [number, number, number] = [Infinity, Infinity, Infinity]
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]

    const include = (row: GraphicGeometry) => {
      const { linearBounds, member } = row
      const position = member.position

      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], linearBounds.min[axis] + position[axis])
        max[axis] = Math.max(max[axis], linearBounds.max[axis] + position[axis])
      }
    }

    for (const id of target) {
      const row = this.rows.get(id)

      if (row) {
        include(row)
        continue
      }

      const group = this.hierarchy.rows.get(id)

      if (group?.group) {
        const bounds = this.readBounds(id)

        if (bounds) {
          for (let axis = 0; axis < 3; axis++) {
            min[axis] = Math.min(min[axis], bounds.min[axis])
            max[axis] = Math.max(max[axis], bounds.max[axis])
          }
        }
      }
    }

    return min[0] === Infinity ? null : { min, max }
  }

  reset() {
    this.groupBounds.clear()
    this.groupExtents = undefined
    this.graphics = new WeakMap()
    this.triangleCount = 0
  }

  dispose() {
    this.hierarchy.dispose()
    this.reset()
    this.extents.dispose()
    this.preparation.dispose()
  }
}

/** Logical containers have no authored transform. Empty groups have no pivot. */
export function groupCenter(
  model: MemberGeometry,
  id: string,
  axis: number
): number | undefined {
  const group = model.groupExtents?.get(id)

  if (
    group &&
    group.members === model.hierarchy.rows.get(id)?.members &&
    group.centers[axis] !== undefined
  ) {
    return group.centers[axis]
  }

  const bounds = model.readBounds(id)

  return bounds ? (bounds.min[axis] + bounds.max[axis]) / 2 : undefined
}

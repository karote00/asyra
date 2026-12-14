import type { CoordinateChanges } from './selection-feedback.js'
import { coordinateKeys, positionTuple } from '../domain/member-properties.js'
import { renderScale } from '../geometry/scale.js'
import type { EngineNeutralRenderStrategy, RenderGraphics } from '@asyra/core'
import {
  presentSpatialMesh,
  updateSpatialMesh,
  updateSpatialCoordinate,
  updateSpatialCoordinates,
  updateSpatialCoordinateRows
} from '@asyra/preset/spatial'
import {
  admitMember,
  memberPropertyFields,
  type Member
} from '../domain/member.js'
import type { MemberGeometry } from './member-geometry.js'

/** Canonical Render owns membership and scheduling; this strategy owns only domain translation. */
export function createMemberRenderStrategy(
  model: MemberGeometry,
  markBounds: (
    id: string,
    linear?: ReturnType<MemberGeometry['linearBoundsFor']>,
    axis?: number | CoordinateChanges,
    coordinate?: number
  ) => void = () => undefined
): EngineNeutralRenderStrategy {
  const strategy: EngineNeutralRenderStrategy = (graphic, data) => {
    const values = data as unknown as Record<string, unknown>
    const member = admitMember({
      name: data.name,
      ...Object.fromEntries(
        memberPropertyFields.map((key) => [
          key,
          key === 'position' ? positionTuple(values) : values[key]
        ])
      )
    })
    const prepared = model.prepareGraphic(graphic, data.id)

    markBounds(data.id)
    presentSpatialMesh(graphic, {
      id: data.id,
      scalarCoordinates: true,
      descriptor: {
        kind: 'mesh',
        shape: prepared.shape,
        position: member.position,
        rotation: member.rotation,
        scale: renderScale(member.scale),
        color: parseInt(member.fill.color.slice(1), 16),
        opacity: member.fill.opacity,
        wireframe: false,
        selectable: !model.hierarchy.isLocked(data.id)
      },
      visible: data.visible !== false
    })
  }

  return Object.assign(strategy, {
    directPropertyBatch: {
      keys: coordinateKeys,

      updateMany(
        graphics: readonly RenderGraphics[],
        rows: readonly { changes: CoordinateChanges }[]
      ) {
        if (!updateSpatialCoordinateRows(graphics, rows)) {
          return false
        }

        for (let i = 0; i < graphics.length; i++) {
          const graphic = graphics[i]

          markBounds(
            graphic.label,
            model.linearBoundsFor(graphic),
            rows[i].changes
          )
        }

        return true
      },

      update(graphic: RenderGraphics, changes: CoordinateChanges) {
        updateSpatialCoordinates(graphic, changes)
        markBounds(graphic.label, model.linearBoundsFor(graphic), changes)
      }
    },
    directPropertyKeys: [
      ...memberPropertyFields.filter((key) => key !== 'position'),
      ...coordinateKeys,
      'name',
      'lock'
    ],

    updateProperty(
      graphic: RenderGraphics,
      key: string,
      before: unknown,
      after: unknown
    ) {
      if (key === 'x' || key === 'y' || key === 'z') {
        updateSpatialCoordinate(graphic, key, after as number)
        markBounds(
          graphic.label,
          model.linearBoundsFor(graphic),
          coordinateKeys.indexOf(key),
          after as number
        )
      } else if (key === 'rotation') {
        model.prepareGraphic(graphic, graphic.label)
        updateSpatialMesh(graphic, { rotation: after as Member['rotation'] })
        markBounds(graphic.label)
      } else if (key === 'fill') {
        const previous = before as Member['fill'],
          next = after as Member['fill']

        updateSpatialMesh(graphic, {
          ...(previous.color === next.color
            ? {}
            : { color: parseInt(next.color.slice(1), 16) }),
          ...(previous.opacity === next.opacity
            ? {}
            : { opacity: next.opacity })
        })
      } else if (key === 'geometry' || key === 'scale') {
        const { shape, shapeChanged } = model.prepareGraphic(
          graphic,
          graphic.label
        )

        markBounds(graphic.label)
        if (shapeChanged || key === 'scale') {
          updateSpatialMesh(graphic, {
            ...(shapeChanged ? { shape } : {}),
            ...(key === 'scale'
              ? { scale: renderScale(after as Member['scale']) }
              : {})
          })
        }
      } else if (key === 'lock') {
        updateSpatialMesh(graphic, {
          selectable: !model.hierarchy.isLocked(graphic.label)
        })
      }
    }
  })
}

export function createMemberGroupRenderStrategy(
  model: MemberGeometry
): EngineNeutralRenderStrategy {
  return Object.assign(() => undefined, {
    directPropertyKeys: ['name', 'lock'],

    updateProperty(graphic: RenderGraphics, key: string) {
      if (key !== 'lock') {
        return
      }

      const visit = (node: RenderGraphics) => {
        if (model.rows.has(node.label)) {
          updateSpatialMesh(node, {
            selectable: !model.hierarchy.isLocked(node.label)
          })
        } else {
          node.children.forEach((child) => visit(child as RenderGraphics))
        }
      }

      visit(graphic)
    }
  })
}

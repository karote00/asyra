import type {
  CoordinateChanges,
  createSelectionFeedback
} from './selection-feedback.js'
import { coordinateKeys, memberValue } from '../domain/member-properties.js'
import { renderScale } from '../geometry/scale.js'
import type {
  FieldUpdateBatch,
  EngineNeutralRenderStrategy,
  RenderGraphics
} from '@asyra/render'
import {
  presentSpatialMesh,
  updateSpatialMesh,
  updateSpatialCoordinate,
  updateSpatialCoordinates,
  updateSpatialCoordinateRows
} from '@asyra/preset/spatial'
import {
  admitMember,
  MemberSpatialFields,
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
  ) => void = () => undefined,
  markPositions?: ReturnType<typeof createSelectionFeedback>['markPositions']
): EngineNeutralRenderStrategy {
  const strategy: EngineNeutralRenderStrategy = (graphic, data) => {
    const values = data as unknown as Record<string, unknown>
    const member = admitMember({
      name: data.name,
      ...Object.fromEntries(
        memberPropertyFields.map((key) => [key, memberValue(key, values)])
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
        rows: readonly { changes: CoordinateChanges }[],
        sample?: FieldUpdateBatch
      ) {
        if (!updateSpatialCoordinateRows(graphics, rows, sample)) {
          return false
        }

        model.invalidatePositions(graphics)
        if (
          sample &&
          markPositions?.(graphics, sample.keys, sample.after, sample.order)
        ) {
          return true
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
        model.invalidateBounds(graphic.label)
        updateSpatialCoordinates(graphic, changes)
        markBounds(graphic.label, model.linearBoundsFor(graphic), changes)
      }
    },
    directPropertyKeys: [...MemberSpatialFields, 'role', 'name', 'lock'],

    updateProperty(
      graphic: RenderGraphics,
      key: string,
      _before: unknown,
      after: unknown
    ) {
      if (key === 'x' || key === 'y' || key === 'z') {
        model.invalidateBounds(graphic.label)
        updateSpatialCoordinate(graphic, key, after as number)
        markBounds(
          graphic.label,
          model.linearBoundsFor(graphic),
          coordinateKeys.indexOf(key),
          after as number
        )
      } else if (key === 'rotation') {
        model.rotateGraphic(graphic, after as Member['rotation'])
        updateSpatialMesh(graphic, { rotation: after as Member['rotation'] })
        markBounds(graphic.label)
      } else if (key === 'fillColor') {
        updateSpatialMesh(graphic, {
          color: parseInt((after as string).slice(1), 16)
        })
      } else if (key === 'fillOpacity') {
        updateSpatialMesh(graphic, { opacity: after as number })
      } else if (key === 'geometry' || key === 'scale') {
        const { shape, shapeChanged } = model.prepareGraphic(
          graphic,
          graphic.label,
          key === 'geometry'
            ? { key, value: after as Member['geometry'] }
            : { key, value: after as Member['scale'] }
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

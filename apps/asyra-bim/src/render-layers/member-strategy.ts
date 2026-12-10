import { renderScale } from '../geometry/scale.js'
import type { EngineNeutralRenderStrategy, RenderGraphics } from '@asyra/core'
import { presentSpatialMesh, updateSpatialMesh } from '@asyra/preset/spatial'
import {
  admitMember,
  memberPropertyFields,
  type Member
} from '../domain/member.js'
import type { PreparedMember } from '../geometry/prepare.js'
import type { ModelProjection } from '../derived-state/model.js'

/** Canonical Render owns membership and scheduling; this strategy owns only domain translation. */
export function createMemberRenderStrategy(
  model: ModelProjection
): EngineNeutralRenderStrategy {
  const geometry = new WeakMap<RenderGraphics, PreparedMember>()

  const strategy: EngineNeutralRenderStrategy = (graphic, data) => {
    const values = data as unknown as Record<string, unknown>
    const member = admitMember({
      name: data.name,
      ...Object.fromEntries(
        memberPropertyFields.map((key) => [key, values[key]])
      )
    })
    const prepared = model.preparation.prepare(
      member,
      model.prepared.get(data.id) ?? model.rows.get(data.id)
    )

    geometry.set(graphic, prepared)
    presentSpatialMesh(graphic, {
      id: data.id,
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
    directPropertyKeys: [...memberPropertyFields, 'name', 'lock'],

    updateProperty(
      graphic: RenderGraphics,
      key: string,
      before: unknown,
      after: unknown
    ) {
      if (key === 'position') {
        updateSpatialMesh(graphic, { position: after as Member['position'] })
      } else if (key === 'rotation') {
        updateSpatialMesh(graphic, { rotation: after as Member['rotation'] })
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
        const prepared = model.rows.get(graphic.label)

        if (!prepared) {
          throw new Error('Applied member geometry is not available')
        }

        const shapeChanged = geometry.get(graphic)?.shape !== prepared.shape

        if (shapeChanged) {
          geometry.set(graphic, prepared)
        }

        if (shapeChanged || key === 'scale') {
          updateSpatialMesh(graphic, {
            ...(shapeChanged ? { shape: prepared.shape } : {}),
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
  model: ModelProjection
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

import { RenderGraphics } from '@asyra/core'
import { presentSpatialMesh, type SpatialField } from '@asyra/preset/spatial'
import { type Member } from '../domain/member.js'
import type { ModelProjection } from '../derived-state/model.js'

/** App read projection; Preset owns mesh updates and Render owns frame scheduling. */
export function createMemberPresentation(
  model: ModelProjection,
  invalidate: () => void
) {
  const layer = new RenderGraphics()
  const graphics = new Map<string, RenderGraphics>()
  const pending = new Map<string, Set<SpatialField>>()
  let disposed = false

  const enqueue = (
    ids: readonly string[],
    fields: readonly SpatialField[] = []
  ) => {
    if (disposed || !ids.length) {
      return
    }

    const wasEmpty = pending.size === 0

    ids.forEach((id) => {
      const changed = pending.get(id) ?? new Set<SpatialField>()

      fields.forEach((field) => changed.add(field))
      pending.set(id, changed)
    })
    if (wasEmpty) {
      invalidate()
    }
  }

  const changed = (
    ids: readonly string[],
    _membership: boolean,
    fields: ReadonlyMap<string, ReadonlySet<keyof Member>>
  ) => {
    for (const id of ids) {
      const input = fields.get(id)

      if (!model.rows.has(id)) {
        enqueue([id])
        continue
      }

      const spatial: SpatialField[] = []

      if (input?.has('position')) {
        spatial.push('position')
      }

      if (input?.has('rotation')) {
        spatial.push('rotation')
      }

      if (input?.has('geometry') || input?.has('deformation')) {
        spatial.push('shape')
      }

      if (input?.has('fill')) {
        spatial.push('color', 'opacity')
      }

      if (spatial.length) {
        enqueue([id], spatial)
      }
    }
  }

  const flags = (
    _ids: readonly string[],
    _structure: boolean,
    affected: readonly string[] = []
  ) => enqueue(affected, ['selectable'])

  model.listeners.add(changed)
  model.hierarchy.listeners.add(flags)

  return {
    registration: {
      name: 'model-members',
      layer,
      zIndex: 1,

      shouldUpdate: () => pending.size > 0,

      update() {
        if (disposed || !pending.size) {
          return false
        }

        for (const [id, changedFields] of pending) {
          const row = model.rows.get(id)
          let graphic = graphics.get(id)

          if (!row) {
            graphic?.destroy()
            graphics.delete(id)
            continue
          }

          if (!graphic) {
            graphic = new RenderGraphics()
            layer.addChild(graphic)
            graphics.set(id, graphic)
          }

          // Only declared spatial inputs reach the shared strategy. Canonical
          // member fields and geometry generation remain ModelProjection-owned.
          const selectable = !model.hierarchy.isLocked(id)
          const descriptor =
            row.descriptor.selectable === selectable
              ? row.descriptor
              : { ...row.descriptor, selectable }

          presentSpatialMesh(graphic, {
            id,
            descriptor,
            changedFields: [...changedFields],
            visible: model.hierarchy.isVisible(id)
          })
        }

        pending.clear()

        return true
      }
    },

    dispose() {
      disposed = true
      model.listeners.delete(changed)
      model.hierarchy.listeners.delete(flags)
      pending.clear()
      graphics.clear()
      layer.destroy()
    }
  }
}

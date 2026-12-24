import { getPropertyComponentAccessor } from '@asyra/props-manager'

/** Observe accepted property changes separately from full-record reads. */
export function observeOwnerChanges(id: string) {
  const { core } = window.modelStudio
  const targets = core.readElementPropertyTargets(
    core
      .getComponentPropertyRelations('model-member')
      .map(({ propertyName }) => ({ elementId: id, propertyName, path: [] }))
  )
  const counters = targets.map(({ propertyId }) => {
    const component = getPropertyComponentAccessor().getPropertyById(propertyId)

    if (!component) {
      throw new Error('Missing property owner')
    }

    const save = component.save.bind(component)
    const value = component.getValue.bind(component)
    const count = {
      keys: Object.keys(value()),
      snapshots: 0,
      projections: 0,
      writes: 0
    }

    component.save = () => {
      count.snapshots++

      return save()
    }

    component.getValue = () => {
      count.projections++

      return value()
    }

    return {
      propertyId,
      count,

      release: () => {
        component.save = save
        component.getValue = value
      }
    }
  })
  const { props } = core.deps
  const original = props.applyPreparedPropertyMutationBatch

  props.applyPreparedPropertyMutationBatch = function (prepared) {
    const result = original.call(this, prepared)

    for (const change of result.evidence) {
      if (!('id' in change)) {
        throw new Error('Unexpected property structure change')
      }

      const owner = counters.find(({ propertyId }) => propertyId === change.id)

      if (
        !owner ||
        !('key' in change) ||
        !owner.count.keys.includes(String(change.key))
      ) {
        throw new Error('Unexpected property change')
      }

      owner.count.writes++
    }

    return result
  }

  return {
    reset() {
      for (const { count } of counters) {
        count.writes = count.projections = count.snapshots = 0
      }
    },

    counts: () => counters.map(({ count }) => ({ ...count })),

    dispose() {
      props.applyPreparedPropertyMutationBatch = original
      counters.forEach(({ release }) => release())
    }
  }
}

/** Contrast an authored, non-undoable change with a presentation-only frame. */
export function writeWithoutHistory(elementId: string, x: number) {
  return window.modelStudio.core.runTransaction(() =>
    window.modelStudio.core.updateElementProperties(
      [{ elementId, values: { x } }],
      { undoable: false, sharedDelivery: 'immediate' }
    )
  )
}

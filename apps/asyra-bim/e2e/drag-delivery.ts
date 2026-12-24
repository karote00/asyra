import type { Page } from './render-test.js'

// The diagnostic checks ordering and values separately from frame timing.
export const deliveryDragCases = ['1', 'current'].includes(
  process.env.MODEL_DRAG_DELIVERY ?? ''
)
  ? [{ selectedCount: 'area', recorded: true, delivery: 'current' } as const]
  : []

export async function observeDragDelivery(page: Page) {
  return page.evaluateHandle(async () => {
    const url = '/e2e/fixtures/render-counters.js'
    const { subscribeToEventBatches } = (await import(
      url
    )) as typeof import('./fixtures/render-counters.js')
    const { core, model } = window.modelStudio
    const scene = core.getPresetDependencies().sceneTree
    const preview = core.updateLocalComputedData
    const update = core.syncComputedToProperty
    const initialDepth = core.getUndoHistoryDepth()
    const selected = new Set(
      core.getUIProperty<string[]>('model.movement-targets')
    )
    const axes = ['x', 'y', 'z'] as const
    let samples = 0,
      members = 0,
      changed = 0,
      writes = 0,
      publications = 0,
      deliveries = 0,
      verified = 0
    let commits = 0,
      rollback = 0,
      depthDuringDrag = -1,
      largestBatch = 0,
      observedAtMs = -1,
      commitMs = -1,
      mouseUpMs = -1,
      nextFrameMs = -1
    let releasedAt = 0,
      publishedBeforeRelease = 0
    let pending: { elementId: string; values: readonly number[] }[] = []
    const failures: string[] = []

    const batch = subscribeToEventBatches((events) => {
      if (releasedAt && events.length > largestBatch) {
        largestBatch = events.length
        observedAtMs = performance.now() - releasedAt
      }
    })

    const release = () => {
      releasedAt = performance.now()
      publishedBeforeRelease = publications
      depthDuringDrag = core.getUndoHistoryDepth() - initialDepth
      requestAnimationFrame(() => {
        nextFrameMs = performance.now() - releasedAt
        batch.unsubscribe()
      })
    }

    const mouseUp = () => {
      if (releasedAt) {
        mouseUpMs = performance.now() - releasedAt
      }
    }

    document.addEventListener('mouseup', mouseUp, { capture: true, once: true })
    document.addEventListener('pointerup', release, {
      capture: true,
      once: true
    })

    core.updateLocalComputedData = (updates) => {
      if (commits) {
        return preview.call(core, updates)
      }

      const rows = window.renderCounters.elementUpdates
      const fields = window.renderCounters.fieldUpdates

      preview.call(core, updates)
      const ids = new Set<string>()

      const batch = 'fields' in updates ? updates : undefined

      if (
        batch &&
        (batch.fields.length !== axes.length ||
          axes.some(
            (key, axis) =>
              batch.fields[axis].key !== key ||
              batch.fields[axis].values.length !== batch.elementIds.length
          ))
      ) {
        throw new Error('Expected all three axes in this perspective sample')
      }

      const count =
        'fields' in updates ? updates.elementIds.length : updates.length

      for (let i = 0; i < count; i++) {
        const elementId =
          'fields' in updates ? updates.elementIds[i] : updates[i].elementId
        const position = model.rows.get(elementId)?.member.position

        if (
          !selected.has(elementId) ||
          ids.has(elementId) ||
          !position ||
          axes.some(
            (key, index) =>
              ('fields' in updates
                ? updates.fields[index].values[i]
                : updates[i].values[key]) !== position[index]
          )
        ) {
          throw new Error(
            'Incorrect member or coordinate in preview ' + samples
          )
        }

        ids.add(elementId)
      }

      if (ids.size !== selected.size) {
        throw new Error('Partial movement sample')
      }

      samples++
      members += window.renderCounters.elementUpdates - rows
      changed += window.renderCounters.fieldUpdates - fields
    }

    core.syncComputedToProperty = (updates, keys, options) => {
      writes++
      if (
        !releasedAt ||
        updates.length !== selected.size ||
        keys.length !== axes.length ||
        axes.some((key, i) => keys[i] !== key) ||
        options?.history ||
        options?.sharedDelivery === 'immediate'
      ) {
        failures.push('Unexpected movement write or delivery policy')
      }

      const ids = new Set<string>()

      pending = updates.map((elementId) => {
        const last = model.rows.get(elementId)?.member.position

        if (
          !selected.has(elementId) ||
          ids.has(elementId) ||
          !last ||
          last.some((v) => !Number.isFinite(v))
        ) {
          throw new Error('Release differs from the final preview')
        }

        ids.add(elementId)

        return { elementId, values: [...last] }
      })

      const previous = window.renderCounters.elementUpdates
      const result = update.call(core, updates, keys, options)

      if (
        !result.changed ||
        previous !== window.renderCounters.elementUpdates
      ) {
        failures.push('Release was empty or projected the preview twice')
      }

      return result
    }

    const offPublication = core.subscribeToSharedPublication((publication) => {
      if (publication.origin !== 'action') {
        return
      }

      publications++
      const first = deliveries

      for (const slice of publication.slices) {
        for (const batch of slice.batches) {
          for (const delivery of batch.deliveries) {
            const offset = deliveries - first
            const next = pending[Math.floor(offset / axes.length)]
            const key = axes[offset % axes.length]
            const change = delivery.payload as {
              id: string
              key: string
              after: unknown
            }

            deliveries++
            if (
              !next ||
              delivery.compensatesDeliveryId !== undefined ||
              delivery.orderedIds.length !== 1 ||
              delivery.orderedIds[0] !== change.id ||
              change.id !==
                scene
                  .getElementById(next.elementId)
                  ?.props.getPropId('memberPosition') ||
              change.key !== key ||
              typeof change.after !== 'number' ||
              change.after !== next.values[offset % axes.length]
            ) {
              if (!failures.length) {
                failures.push('Unexpected delivery ' + deliveries)
              }
            } else {
              verified++
            }
          }
        }
      }

      if (deliveries - first !== selected.size * axes.length) {
        failures.push('Incomplete position publication ' + publications)
      }
    })
    const offStatus = core.subscribeToTransactionStatus((status) => {
      if (status.origin !== 'action') {
        return
      }

      if (status.status === 'committed') {
        commits++
        if (commits === 1) {
          commitMs = performance.now() - releasedAt
        }
      } else if (status.status === 'rolled-back') {
        rollback++
        if (!commits) {
          failures.push('Rejected release')
        }
      }
    })

    return () => {
      core.updateLocalComputedData = preview
      core.syncComputedToProperty = update
      document.removeEventListener('pointerup', release, true)
      document.removeEventListener('mouseup', mouseUp, true)
      offPublication()
      offStatus()
      batch.unsubscribe()

      return {
        samples,
        changed,
        members,
        writes,
        failures,
        publishedBeforeRelease,
        publications,
        deliveries,
        verified,
        commits,
        rollback,
        depthDuringDrag,
        largestBatch,
        observedAtMs,
        commitMs,
        mouseUpMs,
        nextFrameMs,
        finalDepth: core.getUndoHistoryDepth() - initialDepth
      }
    }
  })
}

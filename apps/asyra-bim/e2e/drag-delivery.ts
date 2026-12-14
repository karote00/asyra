import type { Page } from './render-test.js'

// The diagnostic checks ordering and values separately from frame timing.
export const deliveryDragCases = ['1', 'current'].includes(
  process.env.MODEL_DRAG_DELIVERY ?? ''
)
  ? [{ selectedCount: 'area', recorded: true, delivery: 'current' } as const]
  : []

export async function observeDragDelivery(page: Page) {
  return page.evaluateHandle(() => {
    const { core, model } = window.modelStudio
    const scene = core.getPresetDependencies().sceneTree
    const preview = core.updateLocalComputedData
    const update = core.updateElementProperties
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
      commitMs = -1,
      nextFrameMs = -1
    let releasedAt = 0,
      publishedBeforeRelease = 0
    let pending: Parameters<typeof update>[0] = []
    const failures: string[] = []

    const release = () => {
      releasedAt = performance.now()
      publishedBeforeRelease = publications
      depthDuringDrag = core.getUndoHistoryDepth() - initialDepth
      requestAnimationFrame(() => {
        nextFrameMs = performance.now() - releasedAt
      })
    }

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

      for (const { elementId, values } of updates) {
        const position = model.rows.get(elementId)?.member.position

        if (
          !selected.has(elementId) ||
          ids.has(elementId) ||
          !position ||
          axes.some((key, index) => values[key] !== position[index])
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

    core.updateElementProperties = (updates, options) => {
      writes++
      if (
        !releasedAt ||
        updates.length !== selected.size ||
        options?.history ||
        options?.sharedDelivery === 'immediate'
      ) {
        failures.push('Unexpected movement write or delivery policy')
      }

      const ids = new Set<string>()

      for (const { elementId, values } of updates) {
        const last = model.rows.get(elementId)?.member.position

        if (
          !selected.has(elementId) ||
          ids.has(elementId) ||
          !last ||
          axes.some((key, index) => values[key] !== last[index])
        ) {
          throw new Error('Release differs from the final preview')
        }

        ids.add(elementId)
      }

      pending = updates
      const previous = window.renderCounters.elementUpdates
      const result = update.call(core, updates, options)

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
              change.after !== next.values[key]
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
      core.updateElementProperties = update
      document.removeEventListener('pointerup', release, true)
      offPublication()
      offStatus()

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
        commitMs,
        nextFrameMs,
        finalDepth: core.getUndoHistoryDepth() - initialDepth
      }
    }
  })
}

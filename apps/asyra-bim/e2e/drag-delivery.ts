import type { Page } from './render-test.js'

// MODEL_DRAG_DELIVERY=1 compares publication policies. To isolate replay or
// deferred delivery select the named journal control explicitly. These probes
// never replace the unmodified full-App 60 Hz tests.
export const deliveryDragCases = (
  ['current', 'batched', 'immediate-journal', 'transaction-end'] as const
)
  .filter(
    (mode) =>
      process.env.MODEL_DRAG_DELIVERY === mode ||
      (process.env.MODEL_DRAG_DELIVERY === '1' &&
        (mode === 'current' || mode === 'batched'))
  )
  .map(
    (delivery) => ({ selectedCount: 'area', recorded: true, delivery }) as const
  )

type Delivery = (typeof deliveryDragCases)[number]['delivery']

/** Change only public command options, using the real session and transaction owner. */
export async function observeDragDelivery(page: Page, mode: Delivery) {
  return page.evaluateHandle((mode) => {
    const { core } = window.modelStudio
    const configure = core.configureSharedDeliverySequence
    const update = core.updateElementProperties
    const initialDepth = core.getUndoHistoryDepth()
    let sequences = 0
    let samples = 0
    let changed = 0
    let publications = 0
    let deliveries = 0
    const failures: string[] = []
    // Audit the original inputs only in the separate delivery diagnostic.
    const scene = core.getPresetDependencies().sceneTree
    const pending: Parameters<typeof update>[0][] = []
    let offset = 0
    let fieldOffset = 0
    let members = 0
    let verified = 0
    let commits = 0
    let rollback = 0
    let releasedAt = 0
    let commitMs = -1
    let nextFrameMs = -1
    let publishedBeforeRelease = 0
    let depthDuringDrag = -1

    const release = () => {
      releasedAt = performance.now()
      publishedBeforeRelease = publications
      depthDuringDrag = core.getUndoHistoryDepth() - initialDepth
      requestAnimationFrame(() => {
        nextFrameMs = performance.now() - releasedAt
      })
    }

    const offPublication = core.subscribeToSharedPublication((value) => {
      if (value.origin !== 'action' || sequences !== 1) {
        return
      }

      publications++
      for (const slice of value.slices) {
        for (const batch of slice.batches) {
          deliveries += batch.deliveries.length
          if (mode === 'current') {
            for (const delivery of batch.deliveries) {
              const next = pending[0]?.[offset]
              const change = delivery.payload as {
                id: string
                key: string
                after: unknown
              }

              if (
                !next ||
                delivery.compensatesDeliveryId !== undefined ||
                delivery.orderedIds.length !== 1 ||
                delivery.orderedIds[0] !== change.id ||
                change.key !== Object.keys(next.values)[fieldOffset] ||
                typeof change.after !== 'number' ||
                change.id !==
                  scene
                    .getElementById(next.elementId)
                    ?.props.getPropId('memberPosition') ||
                change.after !== next.values[change.key]
              ) {
                if (!failures.length) {
                  failures.push(
                    'Out of order or changed position at delivery ' + verified
                  )
                }

                return
              }

              verified++
              if (++fieldOffset < Object.keys(next.values).length) {
                continue
              }

              fieldOffset = 0
              if (++offset === pending[0].length) {
                pending.shift()
                offset = 0
              }
            }
          }
        }
      }
    })
    const offStatus = core.subscribeToTransactionStatus((status) => {
      if (status.origin !== 'action') {
        return
      }

      if (status.status === 'committed') {
        commits++
        commitMs = performance.now() - releasedAt
      } else if (status.status === 'rolled-back') {
        rollback++
        if (sequences === 1) {
          const cause = status.failure?.cause ?? status.error

          failures.push(
            cause instanceof Error
              ? (cause.stack ?? cause.message)
              : (status.failure?.message ?? 'Unexpected rollback')
          )
        }
      }
    })

    document.addEventListener('pointerup', release, {
      capture: true,
      once: true
    })
    core.configureSharedDeliverySequence = (sequence) => {
      if (sequence.mode !== 'atomic' || sequence.slices.length !== 0) {
        throw new Error('Expected the atomic BIM movement sequence')
      }

      sequences++
      configure.call(
        core,
        mode === 'batched' ? { ...sequence, batchPublications: true } : sequence
      )
    }

    core.updateElementProperties = (updates, options) => {
      if (
        options?.history?.key !== 'model.move:positions' ||
        options.history.mode !== 'replace-latest' ||
        options.sharedDelivery !== 'immediate'
      ) {
        throw new Error('Expected the existing movement command')
      }

      // Shared replace-latest requires immediate delivery. Compare ordinary
      // history with both timings to distinguish timing from replay cost.
      const effective =
        mode === 'transaction-end' || mode === 'immediate-journal'
          ? {
              ...options,
              history: undefined,
              sharedDelivery:
                mode === 'transaction-end' ? mode : options.sharedDelivery
            }
          : options
      const before = window.renderCounters.elementUpdates
      const fieldsBefore = window.renderCounters.fieldUpdates

      if (mode === 'current' && sequences === 1) {
        pending.push(updates)
      }

      const result = update.call(core, updates, effective)
      const count = window.renderCounters.elementUpdates - before

      if (
        updates.length !== 4512 ||
        count !== updates.length ||
        !result.changed
      ) {
        throw new Error(
          `Incomplete position sample: ${count} of ${updates.length}`
        )
      }

      if (sequences === 1) {
        samples++
        members += count
        changed += window.renderCounters.fieldUpdates - fieldsBefore
      }

      return result
    }

    return () => {
      core.configureSharedDeliverySequence = configure
      core.updateElementProperties = update
      document.removeEventListener('pointerup', release, true)
      offPublication()
      offStatus()

      return {
        mode,
        samples,
        changed,
        members,
        sequences,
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
  }, mode)
}

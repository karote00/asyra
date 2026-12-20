import type { SharedPublication } from '@asyra/core/contracts'
import {
  DocumentPublicationContract,
  type CanonicalChange
} from '@asyra/collaboration/document/app-protocol-types'

function createdComponents(change: CanonicalChange) {
  if (change.kind === 'element-creation') {
    return change.properties
  }

  if (change.kind === 'subtree-restore') {
    return change.propsSnapshot.components
  }

  if (change.kind === 'property-components') {
    return change.creations ?? []
  }

  return []
}

export function publicationAssets(publication: SharedPublication): string[] {
  const ids = new Set<string>()

  for (const slice of publication.slices) {
    for (const batch of slice.batches) {
      for (const delivery of batch.deliveries) {
        if (delivery.eventName === DocumentPublicationContract.event) {
          const { changes } = delivery.payload as {
            changes: readonly CanonicalChange[]
          }

          for (const change of changes) {
            const components = createdComponents(change)

            for (const component of components) {
              const { assetId } = component as { assetId?: unknown }

              if (typeof assetId === 'string' && assetId) {
                ids.add(assetId)
              }
            }

            if (change.kind !== 'property-components') {
              continue
            }

            for (const { values } of change.updates) {
              if (typeof values.assetId === 'string' && values.assetId) {
                ids.add(values.assetId)
              }
            }
          }

          continue
        }

        const payload = delivery.payload as {
          key?: string
          after?: unknown
          data?: { assetId?: unknown }[]
        }

        if (
          payload.key === 'assetId' &&
          typeof payload.after === 'string' &&
          payload.after
        ) {
          ids.add(payload.after)
        }

        if (Array.isArray(payload.data)) {
          for (const value of payload.data) {
            if (typeof value.assetId === 'string' && value.assetId) {
              ids.add(value.assetId)
            }
          }
        }
      }
    }
  }

  return [...ids]
}

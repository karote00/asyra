import { prepareDocumentPublication } from './document-publication.js'
import type { CollaborationPublicationSource } from '../index.js'
import type {
  SharedPublication,
  SharedPublicationSlice
} from '@asyra/core/contracts'
import { EventTypes } from '@asyra/core/contracts'
import { SharedDataChannelNames } from '@asyra/utils'
export type PublicationObservation = (
  publicationId: string,
  deliveryCount: number
) => void

const documentChannels = new Set<string>([
  SharedDataChannelNames.SCENE_TREE,
  SharedDataChannelNames.PROPS
])

export interface SharedPublicationSource {
  subscribeToSharedPublication(
    subscriber: (publication: SharedPublication) => void,
    options?: { readonly scope: 'transaction' }
  ): () => void
}

/** Filter channels and their order metadata together, before storage or encoding. */
export const selectDocumentPublication = (
  publication: SharedPublication
): SharedPublication | undefined => {
  let publicationIsDocumentOnly = true
  const slices = publication.slices.flatMap((slice) => {
    const batches = slice.batches.filter(({ channel }) =>
      documentChannels.has(channel)
    )

    if (!batches.length || batches.length !== slice.batches.length) {
      publicationIsDocumentOnly = false
    }

    if (batches.length === 0) {
      return []
    }

    if (batches.length === slice.batches.length) {
      return [slice]
    }

    const retainedIds = new Set(
      batches.flatMap(({ deliveries }) =>
        deliveries.flatMap(({ deliveryId, orderedIds }) => [
          deliveryId,
          ...orderedIds
        ])
      )
    )

    return [
      Object.freeze({
        sliceId: slice.sliceId,
        orderedIds: Object.freeze(
          slice.orderedIds.filter((orderedId) => retainedIds.has(orderedId))
        ),
        batches: Object.freeze(batches)
      } satisfies SharedPublicationSlice)
    ]
  })

  if (!slices.length) {
    return
  }

  return publicationIsDocumentOnly
    ? publication
    : Object.freeze({ ...publication, slices: Object.freeze(slices) })
}

export const prepareCollaborationPublication = (
  source: SharedPublication,
  observe?: PublicationObservation
): SharedPublication | undefined => {
  const publication = selectDocumentPublication(source)

  if (!publication) {
    return
  }

  const { slices } = publication
  const deliveries = slices.flatMap(({ batches }) =>
    batches.flatMap(({ deliveries: batchDeliveries }) => batchDeliveries)
  )

  if (deliveries.length === 0) {
    return
  }

  const firstSlice = slices[0]

  if (!firstSlice) {
    return
  }

  const requiresAtomicCollapse =
    publication.mode === 'atomic' && slices.length > 1
  const transportSlices: readonly SharedPublicationSlice[] =
    requiresAtomicCollapse
      ? Object.freeze([
          Object.freeze({
            sliceId: firstSlice.sliceId,
            orderedIds: Object.freeze(
              slices.flatMap(({ orderedIds }) => orderedIds)
            ),
            batches: Object.freeze(slices.flatMap(({ batches }) => batches))
          })
        ])
      : slices

  if (
    deliveries.some(
      ({ eventName }) =>
        eventName === EventTypes.UPDATE_COMPUTED_DATA ||
        eventName === EventTypes.UPDATE_COMPUTED_DATA_PATCH
    )
  ) {
    throw new Error(
      '[collaboration] local-only computed projection cannot enter a shared publication'
    )
  }

  observe?.(publication.publicationId, deliveries.length)

  return prepareDocumentPublication(
    !requiresAtomicCollapse
      ? publication
      : Object.freeze({
          ...publication,
          slices: transportSlices
        })
  )
}

export const createDocumentCollaborationPublicationSource = (
  source: SharedPublicationSource,
  onPreparationFailure: (source: SharedPublication, error: Error) => void,
  observe?: PublicationObservation
): CollaborationPublicationSource => ({
  subscribe: (subscriber) =>
    source.subscribeToSharedPublication(
      (publication) => {
        let prepared: SharedPublication | undefined

        try {
          prepared = prepareCollaborationPublication(publication, observe)
        } catch (error) {
          onPreparationFailure(
            publication,
            error instanceof Error ? error : new Error(String(error))
          )

          return
        }

        if (prepared) {
          subscriber(prepared)
        }
      },
      { scope: 'transaction' }
    )
})

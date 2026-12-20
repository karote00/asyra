import {
  createDocumentCollaborationPublicationSource as sourceFor,
  prepareCollaborationPublication as prepare,
  type PublicationObservation
} from '@asyra/collaboration/document/factory-adapter'
import {
  getActiveAiDrawingPerformanceProfile,
  recordAiDrawingPerformancePublication
} from '../init/performance/ai-drawing-performance-profile'

export type { SharedPublicationSource } from '@asyra/collaboration/document/factory-adapter'

export const observePublication: PublicationObservation = (
  publicationId,
  deliveryCount
) => {
  const performanceProfile = getActiveAiDrawingPerformanceProfile()

  if (performanceProfile) {
    try {
      recordAiDrawingPerformancePublication(performanceProfile, {
        deliveryCount,
        publicationId
      })
    } catch {
      // Detached profiling cannot alter the canonical transport route.
    }
  }
}

export const prepareCollaborationPublication = (
  publication: Parameters<typeof prepare>[0]
) => prepare(publication, observePublication)

export const createDocumentCollaborationPublicationSource = (
  source: Parameters<typeof sourceFor>[0],
  failure: Parameters<typeof sourceFor>[1]
) => sourceFor(source, failure, observePublication)

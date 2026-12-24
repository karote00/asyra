import type { Core } from '@asyra/core'
import type { SharedPublication } from '@asyra/factory'
import { createDocumentCollaborationPublicationSource } from '@asyra/collaboration/document/factory-adapter'

/** Only successful outer settlements enter the document codec. */
export function observeDocumentCommits(
  core: Core,
  committed: (publication: SharedPublication) => void,
  rejected: (error: Error) => void
) {
  return createDocumentCollaborationPublicationSource(core, (_source, error) =>
    rejected(error)
  ).subscribe(committed)
}

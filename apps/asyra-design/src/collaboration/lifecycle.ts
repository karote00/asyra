import { createCollaboration } from '@asyra/collaboration'
import {
  createCollaborationDocumentSession as createSession,
  createPublicationOutbox,
  type CollaborationSessionController,
  type CollaborationDebugHandle
} from '@asyra/collaboration/document/session'
import { registerCollaborationSessionObservation } from './session-observation'
import { observePublication } from './factory-adapter'
import core from '../contexts'
import type { CollaborationMode } from '../render-app/collaboration-mode'

export {
  createRemotePublicationHandler,
  INITIAL_COLLABORATION_CONNECTION_STATE,
  resolveCollaborationConnectionTransition,
  type CollaborationDebugHandle,
  type CollaborationSessionState,
  type CollaborationSyncState,
  type CollaborationConnectionState,
  type CollaborationSessionNotification
} from '@asyra/collaboration/document/session'

let activeController: CollaborationSessionController | undefined
let activeHandle: CollaborationDebugHandle | undefined

const releaseSessionObservation = registerCollaborationSessionObservation({
  getHandle: () => activeHandle,

  getDocumentScope: () => activeController?.documentScope
})

// The reference service shares a flat key space. Escape the escape
// character too, so every public Design name has a distinct storage key.
const designDocumentKey = (id: string) =>
  /^(?:whiteboard-|bim-|~)/.test(id) ? '~' + id : id

export const createCollaborationDocumentSession = (mode: CollaborationMode) =>
  createSession({
    ...mode,
    fileId: designDocumentKey(mode.fileId.trim()),
    runtime: core,
    compose: createCollaboration,
    observePublication,

    onPrepared(controller) {
      activeController = controller
    },

    onActive(handle) {
      activeHandle = handle
      window.__Collaboration__ = handle
    },

    onDispose(controller) {
      if (activeController === controller) {
        activeController = undefined
        activeHandle = undefined
        delete window.__Collaboration__
      }
    }
  })

export const disposeCollaboration = async (): Promise<void> => {
  const controller = activeController

  activeController = undefined
  activeHandle = undefined
  delete window.__Collaboration__
  await controller?.dispose()
}

export const resetCollaborationDocument = async (
  fileId: string
): Promise<void> => {
  const normalizedFileId = designDocumentKey(fileId.trim())

  if (!normalizedFileId) {
    throw new Error('[collaboration] document Reset fileId is required')
  }

  const controller = activeController

  if (controller) {
    if (controller.identity.documentId !== normalizedFileId) {
      throw new Error(
        '[collaboration] document Reset does not match the active session'
      )
    }

    await controller.resetDocument()
    if (activeController === controller) {
      activeController = undefined
      activeHandle = undefined
      delete window.__Collaboration__
    }

    return
  }

  const outbox = createPublicationOutbox(normalizedFileId)

  await outbox.initialize()
  await outbox.clear()
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    releaseSessionObservation()
    void disposeCollaboration()
  })
}

declare global {
  interface ImportMetaEnv {
    readonly VITE_COLLABORATION_WS_URL?: string
  }
}

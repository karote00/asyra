import type {
  CollaborationTransportWorkerResponse,
  ConnectCollaborationTransportWorkerRequest
} from '@asyra/collaboration/document/collaboration-transport-worker'
import TransportWorker from '@asyra/collaboration/document/collaboration-transport-worker?worker'
import { isRecord } from '@asyra/utils'

export async function profileRecordedTransport(
  fileId: string,
  endpoint: string
) {
  const started = performance.now()
  const worker = new TransportWorker()
  const timings: unknown[] = []

  try {
    return await new Promise<{
      elapsedMs: number
      timings: unknown[]
      elements: number
    }>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Bootstrap transport did not settle')),
        30000
      )

      worker.onerror = (error) => {
        clearTimeout(timeout)
        reject(new Error(error.message))
      }

      worker.onmessage = (
        event: MessageEvent<CollaborationTransportWorkerResponse>
      ) => {
        const message = event.data

        if (
          message.type === 'timing' ||
          message.type === 'diagnostic-counter' ||
          message.type === 'bootstrap-progress'
        ) {
          timings.push({ ...message, atMs: performance.now() - started })
        }

        if (message.type === 'failure') {
          clearTimeout(timeout)
          reject(new Error(message.message))
        }

        if (message.type === 'connected') {
          clearTimeout(timeout)
          const { checkpoint } = message.bootstrap

          if (
            !isRecord(checkpoint) ||
            !isRecord(checkpoint.sceneTree) ||
            !isRecord(checkpoint.sceneTree.elements)
          ) {
            reject(new Error('Missing checkpoint elements'))

            return
          }

          resolve({
            elapsedMs: performance.now() - started,
            timings,
            elements: Object.keys(checkpoint.sceneTree.elements).length
          })
        }
      }

      worker.postMessage({
        type: 'connect',
        generation: 1,
        endpoint,
        identity: {
          documentId: 'profile-document',
          roomId: 'profile-room',
          actorId: 'profile-actor',
          connectionMetadata: { fileId }
        }
      } satisfies ConnectCollaborationTransportWorkerRequest)
    })
  } finally {
    worker.terminate()
  }
}

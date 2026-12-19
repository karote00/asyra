import { expect, it, vi } from 'vitest'
import factory, { type SharedPublication } from '@asyra/factory'
import {
  DocumentPublicationOutbox,
  IndexedDbPublicationOutboxStorage
} from '@asyra/collaboration/document/publication-outbox'
import { CollaborationWebSocketProvider } from '@asyra/collaboration/document/websocket-provider'
import type { CollaborationDebugHandle } from '../../collaboration/lifecycle'
import type { CollaborationMode } from '../../render-app/collaboration-mode'
import core from '../../contexts'

interface DeliveryFixtures {
  startRegisteredDocumentSession(
    mode: CollaborationMode
  ): Promise<CollaborationDebugHandle>
  factoryPublication(id: string): SharedPublication
  createDeferred<T>(): { promise: Promise<T>; resolve: (value: T) => void }
}

function capturePublicationSource() {
  let publish: ((publication: SharedPublication) => void) | undefined

  vi.spyOn(factory, 'subscribeToSharedPublication').mockImplementation(
    (subscriber) => {
      publish = subscriber

      return () => {
        publish = undefined
      }
    }
  )

  return (publication: SharedPublication) => {
    if (!publish) {
      throw new Error('Local publication source is not subscribed')
    }

    publish(publication)
  }
}

// Share the lifecycle suite's Core registration and IndexedDB isolation.
export function registerDeliveryCases({
  startRegisteredDocumentSession,
  factoryPublication,
  createDeferred
}: DeliveryFixtures) {
  it('confirms persistence after earlier publications without blocking later publications', async () => {
    const capture = vi.spyOn(core, 'getCanonicalOwnerSnapshot')
    const publish = capturePublicationSource()
    const send = vi
      .spyOn(
        CollaborationWebSocketProvider.prototype,
        'sendPublicationWithAcceptance'
      )
      .mockImplementation(async (publication) => ({
        publicationId: publication.publicationId,
        sequence: 1
      }))
    const receipt = createDeferred<{
      documentId: string
      documentGeneration: number
      sequence: number
      durableSequence: number
    }>()
    const confirm = vi
      .spyOn(CollaborationWebSocketProvider.prototype, 'confirmPersistence')
      .mockReturnValue(receipt.promise)
    const prepared = {
      fileId: 'file-persistence-boundary',
      actorId: 'actor-lifecycle',
      endpoint: 'ws://127.0.0.1:4101/collaboration'
    }
    const handle = await startRegisteredDocumentSession(prepared)

    publish(factoryPublication('before-confirmation'))
    const confirmation = handle.confirmPersistence()

    await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce())
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ publicationId: 'before-confirmation' }),
      expect.any(Function)
    )
    publish(factoryPublication('after-confirmation'))
    await handle.whenIdle()
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ publicationId: 'after-confirmation' }),
      expect.any(Function)
    )
    receipt.resolve({
      documentId: 'file-persistence-boundary',
      documentGeneration: 0,
      sequence: 1,
      durableSequence: 1
    })
    await expect(confirmation).resolves.toEqual(
      expect.objectContaining({ sequence: 1 })
    )
    expect(capture).not.toHaveBeenCalled()
  })

  it('retains later edits during a blocked send and preserves the confirmation boundary', async () => {
    const publish = capturePublicationSource()
    const fileId = 'file-independent-retention'
    const accepted = createDeferred<{
      publicationId: string
      sequence: number
    }>()
    const started = createDeferred<true>()
    const order: string[] = []
    const append = vi.spyOn(
      DocumentPublicationOutbox.prototype,
      'appendFactoryPublication'
    )

    vi.spyOn(
      CollaborationWebSocketProvider.prototype,
      'sendPublicationWithAcceptance'
    ).mockImplementation(async ({ publicationId }) => {
      order.push(publicationId)
      if (publicationId === 'first') {
        started.resolve(true)

        return accepted.promise
      }

      return { publicationId, sequence: 2 }
    })
    vi.spyOn(
      CollaborationWebSocketProvider.prototype,
      'confirmPersistence'
    ).mockImplementation(async () => {
      order.push('confirm')

      return {
        documentId: fileId,
        documentGeneration: 0,
        sequence: 1,
        durableSequence: 1
      }
    })
    const handle = await startRegisteredDocumentSession({
      fileId,
      actorId: 'actor-lifecycle',
      endpoint: 'ws://127.0.0.1:4101/collaboration'
    })

    publish(factoryPublication('first'))
    await started.promise
    const confirmation = handle.confirmPersistence()

    void confirmation.catch(() => undefined)
    publish(factoryPublication('second'))
    try {
      expect(handle.hasUnpersistedChanges()).toBe(true)
      const outbox = append.mock.contexts[0] as DocumentPublicationOutbox

      await outbox.whenIdle()
      const reopened = new DocumentPublicationOutbox({ fileId })

      await reopened.initialize()
      expect(
        reopened
          .getRecoverablePublications()
          .map((record) => record.publicationId)
      ).toEqual(['first', 'second'])
      expect(handle.hasUnpersistedChanges()).toBe(false)
      expect(order).toEqual(['first'])
    } finally {
      accepted.resolve({ publicationId: 'first', sequence: 1 })
      await handle.whenIdle()
    }

    await expect(confirmation).resolves.toMatchObject({ sequence: 1 })
    expect(order).toEqual(['first', 'confirm', 'second'])
    const drained = new DocumentPublicationOutbox({ fileId })

    await drained.initialize()
    expect(drained.getState()).toEqual({ status: 'synced', pendingCount: 0 })
  })

  it('does not send after local recovery interrupts a pending send prerequisite', async () => {
    const publish = capturePublicationSource()

    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const uploading = createDeferred<undefined>()
    const release = createDeferred<undefined>()
    const send = vi
      .spyOn(
        CollaborationWebSocketProvider.prototype,
        'sendPublicationWithAcceptance'
      )
      .mockResolvedValue({ publicationId: 'first', sequence: 1 })
    const prepared = {
      fileId: 'blocked-upload-storage-failure',
      actorId: 'actor-lifecycle',
      endpoint: 'ws://127.0.0.1:4101/collaboration',

      beforeSend: async () => {
        uploading.resolve(undefined)
        await release.promise
      }
    }
    const handle = await startRegisteredDocumentSession(prepared)

    publish(factoryPublication('first'))
    await uploading.promise
    vi.spyOn(
      IndexedDbPublicationOutboxStorage.prototype,
      'put'
    ).mockRejectedValue(new Error('quota'))
    const failed = createDeferred<undefined>()
    const unsubscribe = handle.onSessionStateChange(({ sync }) => {
      if (sync === 'storage-failed') {
        failed.resolve(undefined)
      }
    })

    publish(factoryPublication('second'))
    try {
      await failed.promise
      expect(handle.hasUnpersistedChanges()).toBe(true)
    } finally {
      unsubscribe()
      release.resolve(undefined)
      await handle.whenIdle()
    }

    expect(send).not.toHaveBeenCalled()
    expect(handle.getSessionState().pendingCount).toBe(2)
  })

  it('cancels a queued persistence confirmation without waiting for a pending publication', async () => {
    const publish = capturePublicationSource()
    const accepted = createDeferred<{
      publicationId: string
      sequence: number
    }>()
    const send = vi
      .spyOn(
        CollaborationWebSocketProvider.prototype,
        'sendPublicationWithAcceptance'
      )
      .mockReturnValue(accepted.promise)
    const confirm = vi.spyOn(
      CollaborationWebSocketProvider.prototype,
      'confirmPersistence'
    )
    const prepared = {
      fileId: 'file-persistence-cancel',
      actorId: 'actor-lifecycle',
      endpoint: 'ws://127.0.0.1:4101/collaboration'
    }
    const handle = await startRegisteredDocumentSession(prepared)

    publish(factoryPublication('pending-publication'))
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce())
    const controller = new AbortController()
    let failure: unknown
    const confirmation = handle
      .confirmPersistence(controller.signal)
      .catch((error: unknown) => {
        failure = error
      })

    controller.abort(new Error('Cancelled confirmation'))
    try {
      await vi.waitFor(() =>
        expect(failure).toEqual(new Error('Cancelled confirmation'))
      )
    } finally {
      accepted.resolve({ publicationId: 'pending-publication', sequence: 1 })
      await confirmation
      await handle.whenIdle()
    }

    expect(confirm).not.toHaveBeenCalled()
  })
}

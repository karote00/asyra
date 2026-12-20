import { prepareDocumentPublication } from '@asyra/collaboration/document/document-publication'
import type { SharedPublication } from '@asyra/factory'
import { Buffer } from 'node:buffer'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()

  return { ...actual, writeFile: vi.fn(actual.writeFile) }
})
import { createFormalInitialDocument } from '@asyra/collaboration/document/initial-document'
import {
  CollaborationMessageTypes,
  encodePublicationMessageFrames
} from '@asyra/collaboration/document/protocol'
import { createFileDocumentMaterializationStore } from '../document-backend-store'
import { createDocumentBackendServer } from '../document-backend'
import { createDocumentMaterializationService } from '../document-materializer'

const dataDirectory = resolve(
  process.cwd(),
  'server/__tests__/.document-backend-reset-store'
)

afterEach(async () => {
  await rm(dataDirectory, { force: true, recursive: true })
})

describe('document backend destructive Reset boundary', () => {
  it('rejects an exhausted generation without replacing the durable checkpoint', async () => {
    const store = createFileDocumentMaterializationStore(dataDirectory)

    await store.transact('generation-limit', async (current, commit) => {
      commit({ ...current, documentGeneration: Number.MAX_SAFE_INTEGER })
    })
    const before = await store.readCheckpoint('generation-limit')

    await expect(store.resetCheckpoint('generation-limit')).rejects.toThrow(
      /generation/i
    )
    await expect(store.readCheckpoint('generation-limit')).resolves.toEqual(
      before
    )
  })

  it('retains the Reset generation when the next publication becomes durable', async () => {
    await mkdir(dataDirectory, { recursive: true })
    const store = createFileDocumentMaterializationStore(dataDirectory)

    await expect(store.resetCheckpoint('file/a')).resolves.toBe(1)
    const publication: SharedPublication = {
      publicationId: 'publication-after-reset',
      artifactId: 'artifact-after-reset',
      transactionId: 1,
      origin: 'action',
      mode: 'atomic',
      slices: [
        {
          sliceId: 'slice-after-reset',
          orderedIds: ['delivery-after-reset'],
          batches: [
            {
              batchId: 'batch-after-reset',
              channel: 'sceneTree',
              deliveries: [
                {
                  deliveryId: 'delivery-after-reset',
                  eventName: 'removeElements',
                  orderedIds: ['element-before-reset'],
                  payload: {
                    action: 'removeElements',
                    eventName: 'removeElements',
                    undoType: 'addElements',
                    undoAction: 'addElements',
                    entries: [
                      {
                        data: {
                          id: 'element-before-reset',
                          type: 'rectangle',
                          parentId: 'workspace',
                          props: {}
                        },
                        parentId: 'workspace',
                        index: 0
                      }
                    ]
                  }
                }
              ]
            }
          ]
        }
      ]
    }
    const encodedPublicationFrames = encodePublicationMessageFrames({
      type: CollaborationMessageTypes.PUBLICATION,
      publication: prepareDocumentPublication(publication),
      fromActorId: 'actor-after-reset',
      sequence: 1
    }).map((frame) => Buffer.from(frame).toString('base64'))
    const materializer = createDocumentMaterializationService({
      store,

      authorize: async () => undefined,

      applyCanonicalChanges: async (document) => document
    })

    await materializer.materialize({
      protocolVersion: 1,
      batchId: 'persistence-batch-after-reset',
      documentId: 'file/a',
      expectedDurableSequence: 0,
      firstSequence: 1,
      lastSequence: 1,
      entries: [
        {
          documentId: 'file/a',
          sequence: 1,
          publicationId: publication.publicationId,
          encodedPublicationFrames
        }
      ]
    })

    await expect(store.readCheckpoint('file/a')).resolves.toMatchObject({
      documentGeneration: 1,
      durableSequence: 1
    })
  })

  it('replaces the stored checkpoint with one formal empty document', async () => {
    await mkdir(dataDirectory, { recursive: true })
    const store = createFileDocumentMaterializationStore(dataDirectory)

    await store.transact('file/a', async (current, commit) => {
      commit({
        ...current,
        document: {
          ...createFormalInitialDocument(),
          sceneTree: {
            workspace: 'workspace',
            workspaceList: ['workspace'],
            elements: {
              workspace: {
                id: 'workspace',
                name: 'Workspace',
                type: 'workspace',
                parentId: '',
                visible: true,
                lock: false,
                children: ['element-a']
              },
              'element-a': {
                id: 'element-a',
                name: 'Rectangle',
                type: 'rectangle',
                parentId: 'workspace',
                visible: true,
                lock: false
              }
            }
          }
        },
        durableSequence: 7
      })
    })
    const backend = createDocumentBackendServer({
      dataDirectory,
      port: 0
    })
    const address = await backend.listen()

    try {
      const endpoint = `http://${address.host}:${String(
        address.port
      )}/api/documents/file%2Fa`
      const unrelatedDelete = await fetch(`${endpoint}/unknown`, {
        method: 'DELETE'
      })

      expect(unrelatedDelete.status).toBe(404)

      const reset = await fetch(endpoint, { method: 'DELETE' })

      expect(reset.status).toBe(200)
      const checkpoint = await fetch(`${endpoint}/bootstrap-checkpoint`)

      await expect(checkpoint.json()).resolves.toEqual({
        checkpoint: createFormalInitialDocument(),
        durableSequence: 0,
        documentGeneration: 1
      })

      const secondReset = await fetch(endpoint, { method: 'DELETE' })

      expect(secondReset.status).toBe(200)
      const secondCheckpoint = await fetch(`${endpoint}/bootstrap-checkpoint`)

      await expect(secondCheckpoint.json()).resolves.toEqual({
        checkpoint: createFormalInitialDocument(),
        durableSequence: 0,
        documentGeneration: 2
      })
    } finally {
      await backend.close()
    }
  })
})

it('records checkpoint admission, serialization, write and rename in durable order', async () => {
  const store = createFileDocumentMaterializationStore(dataDirectory)
  const events: string[] = []
  const details: Record<string, unknown>[] = []

  await store.transact(
    'observed',
    async (current, commit) => {
      commit({ ...current, durableSequence: 7 })
    },
    {
      span: (stage) => {
        events.push(`${stage}:start`)

        return () => {
          events.push(`${stage}:end`)
        }
      },

      detail: (value) => {
        details.push(value)
      }
    }
  )
  expect(events).toEqual([
    'checkpoint-admission-wait:start',
    'checkpoint-admission-wait:end',
    'checkpoint-read:start',
    'checkpoint-read:end',
    'checkpoint-serialization:start',
    'checkpoint-serialization:end',
    'checkpoint-write:start',
    'checkpoint-write:end',
    'checkpoint-rename:start',
    'checkpoint-rename:end'
  ])
  expect(details).toContainEqual(
    expect.objectContaining({ durableSequence: 7, bytes: expect.any(Number) })
  )
  expect((await store.readCheckpoint('observed')).durableSequence).toBe(7)
})
it('keeps checkpoint durability independent from diagnostic failures', async () => {
  const store = createFileDocumentMaterializationStore(dataDirectory)

  await store.transact(
    'observer-failure',
    async (current, commit) => {
      commit({ ...current, durableSequence: 3 })
    },
    {
      span: () => {
        throw new Error('observer unavailable')
      },

      detail: () => {
        throw new Error('observer unavailable')
      }
    }
  )
  expect((await store.readCheckpoint('observer-failure')).durableSequence).toBe(
    3
  )
})

it('keeps the previous cached and on-disk watermark when checkpoint writing fails', async () => {
  const store = createFileDocumentMaterializationStore(dataDirectory)

  await store.transact('failed-write', async (current, commit) => {
    commit({ ...current, durableSequence: 1 })
  })
  vi.mocked(writeFile).mockRejectedValueOnce(
    new Error('checkpoint write failed')
  )
  await expect(
    store.transact('failed-write', async (current, commit) => {
      commit({ ...current, durableSequence: 2 })
    })
  ).rejects.toThrow('checkpoint write failed')
  expect((await store.readCheckpoint('failed-write')).durableSequence).toBe(1)
  const freshStore = createFileDocumentMaterializationStore(dataDirectory)

  expect(
    (await freshStore.readCheckpoint('failed-write')).durableSequence
  ).toBe(1)
})

it('retains document changes and retry identity across failed writes, Undo, Redo and fresh stores', async () => {
  const { applyCanonicalChangesToDocument } =
    await import('@asyra/collaboration/document/document-canonical-reducer')
  const apply = vi.fn(applyCanonicalChangesToDocument)

  const open = () =>
    createDocumentMaterializationService({
      store: createFileDocumentMaterializationStore(dataDirectory),

      authorize: async () => undefined,

      applyCanonicalChanges: apply
    })

  const makeBatch = (
    sequence: number,
    origin: 'action' | 'undo' | 'redo',
    before: string,
    after: string
  ) => {
    const publication = prepareDocumentPublication({
      publicationId: `publication-${sequence}`,
      artifactId: `artifact-${sequence}`,
      transactionId: sequence,
      origin,
      mode: 'atomic',
      slices: [
        {
          sliceId: `slice-${sequence}`,
          orderedIds: [`delivery-${sequence}`],
          batches: [
            {
              batchId: `source-${sequence}`,
              channel: 'sceneTree',
              deliveries: [
                {
                  deliveryId: `delivery-${sequence}`,
                  orderedIds: [`delivery-${sequence}`],
                  eventName: 'updateElementData',
                  payload: {
                    action: 'updateElementData',
                    eventName: 'updateElementData',
                    id: 'workspace',
                    changes: [{ key: 'name', before, after }]
                  }
                }
              ]
            }
          ]
        }
      ]
    })

    return {
      protocolVersion: 1,
      documentId: 'reload-proof',
      batchId: `request-${sequence}`,
      expectedDurableSequence: sequence - 1,
      firstSequence: sequence,
      lastSequence: sequence,
      entries: [
        {
          documentId: 'reload-proof',
          sequence,
          publicationId: publication.publicationId,
          encodedPublicationFrames: encodePublicationMessageFrames({
            type: CollaborationMessageTypes.SEND_PUBLICATION,
            requestId: `wire-${sequence}`,
            publication
          }).map((frame) => Buffer.from(frame).toString('base64'))
        }
      ]
    }
  }

  const first = makeBatch(1, 'action', 'Workspace', 'Edited')

  vi.mocked(writeFile).mockRejectedValueOnce(
    new Error('checkpoint write failed')
  )
  await expect(open().materialize(first)).rejects.toThrow(
    'checkpoint write failed'
  )
  const failed =
    await createFileDocumentMaterializationStore(dataDirectory).readCheckpoint(
      'reload-proof'
    )

  expect(failed.durableSequence).toBe(0)
  expect(failed.document.sceneTree.elements.workspace?.name).toBe('Workspace')
  await open().materialize(first)
  apply.mockClear()
  await open().materialize(first)
  expect(apply).not.toHaveBeenCalled()
  await open().materialize(makeBatch(2, 'undo', 'Edited', 'Workspace'))
  const undone =
    await createFileDocumentMaterializationStore(dataDirectory).readCheckpoint(
      'reload-proof'
    )

  expect(undone.document.sceneTree.elements.workspace?.name).toBe('Workspace')
  const redo = makeBatch(3, 'redo', 'Workspace', 'Edited')

  await open().materialize(redo)
  const loaded =
    await createFileDocumentMaterializationStore(dataDirectory).readCheckpoint(
      'reload-proof'
    )

  expect(loaded.document.sceneTree.elements.workspace?.name).toBe('Edited')
  expect(loaded.durableSequence).toBe(3)
  expect(Object.keys(loaded.publicationDigests ?? {})).toHaveLength(3)
  apply.mockClear()
  await open().materialize(redo)
  expect(apply).not.toHaveBeenCalled()

  const backend = createDocumentBackendServer({ dataDirectory, port: 0 })
  const address = await backend.listen()

  try {
    const baseURL = `http://${address.host}:${String(address.port)}`
    const { createHttpDocumentPersistenceClient } =
      await import('../document-persistence-client')
    const client = createHttpDocumentPersistenceClient({ baseURL })
    const room = await client.readCheckpoint('reload-proof', undefined, {
      restorePublicationSequences: true
    })

    expect(room.publicationSequences?.get('publication-3')).toBe(3)
    expect(await client.readCheckpoint('reload-proof')).not.toHaveProperty(
      'publicationSequences'
    )

    const verify = (batch: typeof redo, generation = 0) =>
      client.sendBatch({ ...batch, verifyGeneration: generation })

    await expect(verify(redo)).resolves.toEqual({ durableSequence: 3 })
    await expect(
      verify(makeBatch(3, 'redo', 'Workspace', 'Changed'))
    ).rejects.toThrow(/409/)
    await expect(
      verify(makeBatch(4, 'action', 'Edited', 'Unexpected'))
    ).rejects.toThrow(/409/)
    await expect(verify(redo, 1)).rejects.toThrow(/409/)
    expect((await client.readCheckpoint('reload-proof')).durableSequence).toBe(
      3
    )
    await client.resetCheckpoint('reload-proof')
    await expect(
      verify(makeBatch(1, 'action', 'Workspace', 'Edited'))
    ).rejects.toThrow(/409/)
    expect((await client.readCheckpoint('reload-proof')).durableSequence).toBe(
      0
    )
  } finally {
    await backend.close()
  }
})

it('migrates old text fills before applying and persisting new property updates', async () => {
  const { applyCanonicalChangesToDocument } =
    await import('@asyra/collaboration/document/document-canonical-reducer')
  const document = createFormalInitialDocument()

  document.sceneTree.elements.text = {
    id: 'text',
    type: 'text',
    name: 'Saved text',
    parentId: 'workspace',
    visible: true,
    lock: false,
    props: { typography: 'typography' }
  }
  document.props.typography = {
    id: 'typography',
    type: 'typography',
    text: 'Saved content',
    textColor: '#314F32'
  }
  const record = {
    document,
    documentGeneration: 3,
    durableSequence: 7,
    publicationSequences: {},
    batches: {}
  }

  await mkdir(dataDirectory, { recursive: true })
  await writeFile(
    resolve(
      dataDirectory,
      `${Buffer.from('old-text').toString('base64url')}.json`
    ),
    JSON.stringify({ protocolVersion: 1, documentId: 'old-text', record })
  )
  const store = createFileDocumentMaterializationStore(dataDirectory)
  const loaded = await store.readCheckpoint('old-text')

  expect(loaded.document.props['text-fill']).toMatchObject({
    color: '#314F32',
    opacity: 1
  })
  await store.transact('old-text', async (current, commit) => {
    commit({
      ...current,
      document: applyCanonicalChangesToDocument(current.document, [
        {
          kind: 'property-components',
          updates: [{ propertyId: 'text-fill', values: { opacity: 0.35 } }]
        }
      ])
    })
  })
  const restored =
    await createFileDocumentMaterializationStore(dataDirectory).readCheckpoint(
      'old-text'
    )

  expect(restored.document.props['text-fill']).toMatchObject({
    color: '#314F32',
    opacity: 0.35
  })
  expect(restored.document.props.typography).not.toHaveProperty('textColor')
  expect(restored.documentGeneration).toBe(3)
  expect(restored.durableSequence).toBe(7)
})

it.each([undefined, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])(
  'rejects stored generation %s without inferring or replacing the checkpoint',
  async (generation) => {
    await mkdir(dataDirectory, { recursive: true })
    const file = resolve(
      dataDirectory,
      `${Buffer.from('invalid').toString('base64url')}.json`
    )
    const content = JSON.stringify({
      protocolVersion: 1,
      documentId: 'invalid',
      record: {
        document: createFormalInitialDocument(),
        documentGeneration: generation,
        durableSequence: 0,
        publicationSequences: {},
        batches: {}
      }
    })

    await writeFile(file, content)
    const store = createFileDocumentMaterializationStore(dataDirectory)

    await expect(store.readCheckpoint('invalid')).rejects.toThrow('is invalid')
    await expect(store.resetCheckpoint('invalid')).rejects.toThrow('is invalid')
    expect(await readFile(file, 'utf8')).toBe(content)
  }
)

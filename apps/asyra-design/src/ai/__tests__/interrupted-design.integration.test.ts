// @vitest-environment node
import { createDesignReviewAction } from '../review-action'
import { createLocalDesignWorkflow } from '../../../server/local-design-workflow'
import { createLocalDesignTools } from '../../../server/local-design-tools'
import { createLocalOperationTools } from '../../../server/local-operation-tools'
import { invokeLocalTool } from '../../../server/local-tool-invocation'
import { deliverPreparedDesign } from '../prepared-design'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Buffer } from 'node:buffer'
import core from '@asyra/core'
import factory from '@asyra/factory'
import props from '@asyra/props-manager'
import scene from '@asyra/scene-tree'
import { applyPreset, PresetDefaults, PresetProfiles } from '@asyra/preset'
import {
  createAiAgentRuntime,
  type AiBatchReceipt
} from '@asyra/ai-agent-runtime'
import { createAiTransactionRunner } from '../transaction'
import { createPreparedDesignAction } from '../design-actions'
import { observeAiAction } from '../runtime-input'
import {
  prepareDesign,
  createDesignPreparationSession
} from '../../../server/design-preparation'
import { elementApis } from '../../common-apis'
import { readDocumentPublicationSlices } from '@asyra/collaboration/document/document-publication'
import { prepareCollaborationPublication } from '../../collaboration/factory-adapter'
import { applyCanonicalChangesToDocument } from '@asyra/collaboration/document/document-canonical-reducer'
import { createDocumentMaterializationService } from '../../../server/document-materializer'
import { createFileDocumentMaterializationStore } from '../../../server/document-backend-store'
import {
  CollaborationMessageTypes,
  encodePublicationMessageFrames
} from '@asyra/collaboration/document/protocol'
import type { AppDocumentData } from '@asyra/collaboration/document/app-protocol-types'
import type { SharedPublication } from '@asyra/factory'

const persistPublications = async (
  initial: AppDocumentData,
  publications: readonly SharedPublication[]
): Promise<AppDocumentData> => {
  const parent = resolve(import.meta.dirname, '../../../../../tmp')

  await mkdir(parent, { recursive: true })
  const directory = await mkdtemp(resolve(parent, 'interrupted-document-'))

  try {
    const documentId = 'interrupted-drawing'
    const store = createFileDocumentMaterializationStore(directory)

    await store.transact(documentId, async (current, commit) => {
      commit({ ...current, document: initial })
    })
    const materializer = createDocumentMaterializationService({
      store,

      authorize: async () => undefined,

      applyCanonicalChanges: applyCanonicalChangesToDocument
    })
    const batch = {
      protocolVersion: 1,
      batchId: 'drawing-publications',
      documentId,
      expectedDurableSequence: 0,
      firstSequence: 1,
      lastSequence: publications.length,
      entries: publications.map((publication, index) => ({
        documentId,
        sequence: index + 1,
        publicationId: publication.publicationId,
        encodedPublicationFrames: encodePublicationMessageFrames({
          type: CollaborationMessageTypes.PUBLICATION,
          publication,
          fromActorId: 'drawing-client',
          sequence: index + 1
        }).map((frame) => Buffer.from(frame).toString('base64'))
      }))
    }

    await expect(materializer.materialize(batch)).resolves.toEqual({
      durableSequence: publications.length
    })
    // A lost persistence acknowledgement may retry the same batch, never redraw.
    await expect(materializer.materialize(batch)).resolves.toEqual({
      durableSequence: publications.length
    })
    const reloaded =
      await createFileDocumentMaterializationStore(directory).readCheckpoint(
        documentId
      )

    expect(reloaded.durableSequence).toBe(publications.length)
    expect(Object.keys(reloaded.publicationSequences)).toHaveLength(
      publications.length
    )

    return reloaded.document
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

const projectedSnapshot = () => {
  const tree = scene.save()
  const ids: string[] = []

  const visit = (id: string) => {
    ids.push(id)
    const children =
      (tree.elements[id] as { children?: string[] }).children ?? []

    children.forEach(visit)
  }

  ;(tree.elements[tree.workspace] as { children: string[] }).children.forEach(
    visit
  )
  expect(core.getUIProperty('flattenedElementIds')).toEqual(ids)
  const rows =
    core.getUIProperty<
      Record<string, { parentId?: string; children?: string[] }>
    >('elementDataMap')

  for (const id of ids) {
    expect(rows?.[id].parentId).toBe(tree.elements[id].parentId)
    const children = (tree.elements[id] as { children?: string[] }).children

    if (children) {
      expect(rows?.[id].children).toEqual(children)
    }
  }

  return { version: '1.0.0', props: props.save(), sceneTree: tree }
}

beforeAll(() => {
  applyPreset(core, {
    profile: PresetProfiles.CUSTOM,
    defaults: [
      PresetDefaults.BASIC_SHAPES,
      PresetDefaults.CONTAINERS,
      PresetDefaults.VECTOR,
      PresetDefaults.SELECTION,
      PresetDefaults.UI_CONTEXT
    ]
  })
})

beforeEach(() => factory.transact.reset())

it.each(['admission', 'member-rollback', 'abort'] as const)(
  'preserves interrupted canonical members through receipts, Undo, Redo, publication and reload after %s',
  async (interruption) => {
    const initial = {
      version: '1.0.0',
      props: {},
      sceneTree: {
        workspace: 'workspace',
        workspaceList: ['workspace'],
        elements: {
          workspace: {
            id: 'workspace',
            type: 'workspace',
            name: 'Workspace',
            parentId: '',
            visible: true,
            lock: false,
            children: []
          }
        }
      }
    }

    core.load(initial)
    const snapshot = projectedSnapshot
    const design = prepareDesign(
      {
        type: 'group',
        name: 'Repeated facade',
        children: Array.from({ length: 40 }, (_, index) => ({
          type: index % 2 ? 'vector' : 'rect',
          ...(index % 2
            ? {
                rings: [
                  [
                    { x: 0, y: 0 },
                    { x: 30, y: 0 },
                    { x: 30, y: 40 },
                    { x: 0, y: 40 }
                  ]
                ]
              }
            : {}),
          key: `panel-${index}`,
          name: `Panel ${index}`,
          x: index * 50,
          y: 20,
          width: 30,
          height: 40,
          fill: index % 2 ? '#246080' : '#80a0b0'
        }))
      },
      'interrupted'
    )
    let clock = 0
    let yields = 0
    const controller = new AbortController()
    const publications: SharedPublication[] = []
    const stop = core.subscribeToSharedPublication((p) => {
      const document = prepareCollaborationPublication(p)

      if (document) {
        publications.push(document)
      }
    })
    const action = observeAiAction(
      createPreparedDesignAction(undefined, async () => {
        // The real grouped owner refuses admission of the next member.
        yields++
        if (yields === 2) {
          clock = 2
          if (interruption === 'abort') {
            controller.abort()
          }
        }
      })
    )
    const now = vi.spyOn(Date, 'now').mockImplementation(() => clock)
    const runner = createAiTransactionRunner({
      getMutationDeadline: () => (interruption === 'admission' ? 1 : undefined)
    })
    let receipt: AiBatchReceipt | undefined
    const runtime = createAiAgentRuntime({
      provider: {
        requestActionBatch: async (_input, options) => {
          receipt = await options.executeBatch?.({
            batchId: 'draw',
            actions: [
              {
                id: 'apply',
                name: action.name,
                arguments: { design: deliverPreparedDesign(design) },
                summary: 'Build facade'
              }
            ]
          })

          return {
            batchId: 'report',
            actions: [
              { id: 'report', name: 'report', arguments: {}, summary: 'Report' }
            ]
          }
        }
      },
      actionDefinitions: [
        action,
        {
          name: 'report',
          description: 'Report',
          inputSchema: {},
          revision: 1,
          outputSchema: true,
          effect: 'read',
          resources: [],
          lifecycle: {
            cancellation: 'cooperative',
            retry: 'never',
            output: 'value'
          },

          execute: async () => ({ reported: true })
        }
      ],
      contextProvider: { getContext: async () => ({}) },
      permissionPolicy: { evaluate: () => 'allow' },
      confirmationHandler: { confirm: async () => true },
      transactionRunner: {
        run: (label, execute, request) =>
          runner.run(
            label,
            (mutate) =>
              execute(async (write, settled) => {
                if (!mutate) {
                  throw new Error('Missing grouped executor')
                }

                return mutate(() => {
                  const value = write()

                  if (clock >= 2 && interruption === 'member-rollback') {
                    throw new Error('Member failed after writing')
                  }

                  return value
                }, settled)
              }),
            request
          )
      }
    })

    try {
      const result = await runtime.run({
        intent: 'Build facade',
        signal: controller.signal
      })
      const evidence = interruption === 'abort' ? result : receipt

      if (interruption === 'abort') {
        expect(receipt).toBeUndefined()
        expect(result).toMatchObject({
          status: 'cancelled',
          transaction: { status: 'committed' }
        })
      } else {
        expect(receipt).toMatchObject({
          failure: { settlement: 'partial', actionId: 'apply' }
        })
      }

      expect(evidence).toMatchObject({
        actionResults: [
          {
            result: {
              compositionId: design.rootId,
              status: 'partial',
              appliedElementCount: 33,
              appliedRange: { start: 0, end: 33 }
            }
          }
        ]
      })
      expect(yields).toBe(2)
      const retained = snapshot()

      expect(Object.keys(retained.sceneTree.elements).sort()).toEqual(
        [
          'workspace',
          ...design.entries.slice(0, 33).map((e) => e.descriptor.id)
        ].sort()
      )
      expect(factory.getUndoHistoryDepth()).toBe(1)
      // A new request cannot replay the whole artifact over retained members.
      const retry = createAiAgentRuntime({
        provider: {
          requestActionBatch: async () => ({
            batchId: 'retry',
            actions: [
              {
                id: 'retry',
                name: action.name,
                arguments: { design: deliverPreparedDesign(design) },
                summary: 'Retry'
              }
            ]
          })
        },
        actionDefinitions: [action],
        contextProvider: { getContext: async () => ({}) },
        permissionPolicy: { evaluate: () => 'allow' },
        confirmationHandler: { confirm: async () => true },
        transactionRunner: createAiTransactionRunner()
      })

      try {
        const rejected = await retry.run({
          intent: 'Retry',
          signal: new AbortController().signal
        })

        expect(rejected.status).toBe('failed')
        expect(snapshot()).toEqual(retained)
        expect(factory.getUndoHistoryDepth()).toBe(1)
        expect(yields).toBe(2)
      } finally {
        await retry.dispose()
      }

      await factory.undo()
      expect(snapshot()).toEqual(initial)
      await factory.redo()
      expect(snapshot()).toEqual(retained)
      await Promise.resolve()
      stop()
      expect(publications.length).toBeGreaterThan(0)
      const persisted = await persistPublications(initial, publications)

      expect(persisted).toEqual(retained)
      core.load(initial)
      factory.transact.reset()
      let echoes = 0
      const unlisten = core.subscribeToSharedPublication(() => echoes++)

      try {
        for (const p of publications) {
          await core.applyRemoteCanonicalChangeSlices({
            origin: p.origin,
            // Same validated App-wire to Core boundary as the collaboration adapter.
            slices: readDocumentPublicationSlices(p) as Parameters<
              typeof core.applyRemoteCanonicalChangeSlices
            >[0]['slices']
          })
        }

        await Promise.resolve()
        expect(snapshot()).toEqual(retained)
        expect(factory.getUndoHistoryDepth()).toBe(0)
        expect(echoes).toBe(0)
      } finally {
        unlisten()
      }

      core.load(persisted)
      expect(snapshot()).toEqual(retained)
    } finally {
      stop()
      now.mockRestore()
      await runtime.dispose()
    }
  }
)

it.each(['vertices', 'ellipse'])(
  'continues only retained remaining parts after cancellation with real history and durable state (%s)',
  async (geometry) => {
    const initial = {
      version: '1.0.0',
      props: {},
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
            children: []
          }
        }
      }
    }

    core.load(initial)
    const snapshot = projectedSnapshot
    // The existing test budget makes two retained partitions cheaply; this tests
    // continuation, not budget admission or a changed production limit.
    const session = createDesignPreparationSession(
      undefined,
      undefined,
      undefined,
      2000
    )
    const draftId = session.retainRejectedDraft({
      type: 'group',
      name: 'Facade',
      brief: {
        intent: 'Repeat facade panels',
        viewpoint: 'Oblique',
        sources: ['User dimensions'],
        assumptions: ['Finish provisional'],
        checks: []
      },
      projection: {
        azimuth: 30,
        elevation: 25,
        scale: 1,
        originX: 0,
        originY: 0
      },
      children: Array.from({ length: 2001 }, (_, index) => ({
        type: 'projected-face',
        key: `panel-${index}`,
        name: `Panel ${index}`,
        ...(geometry === 'ellipse'
          ? {
              ellipse: {
                center: { x: index * 2, y: 0, z: 1 },
                u: { x: 0.5, y: 0, z: 0 },
                v: { x: 0, y: 0, z: 1 }
              }
            }
          : {
              vertices: [
                { x: index * 2, y: 0, z: 0 },
                { x: index * 2 + 1, y: 0, z: 0 },
                { x: index * 2 + 1, y: 0, z: 2 },
                { x: index * 2, y: 0, z: 2 }
              ]
            }),
        fill: index % 2 ? '#246080' : '#80a0b0'
      }))
    })

    if (!draftId) {
      throw new Error('Missing retained source')
    }

    const freshSignal = () => new AbortController().signal

    const firstRepair = { draftId, partition: 0 }
    const first = await session.prepareAsync(
      session.repairDraft(firstRepair),
      freshSignal(),
      firstRepair
    )
    const firstDesign = session.resolve(first.artifactId)

    expect(first.review).toMatchObject({
      intent: 'Repeat facade panels',
      checks: []
    })
    const controller = new AbortController()
    const create = vi.spyOn(elementApis, 'createElementsInParent')
    const publications: SharedPublication[] = []
    const stop = core.subscribeToSharedPublication((p) => {
      const document = prepareCollaborationPublication(p)

      if (document) {
        publications.push(document)
      }
    })
    const action = observeAiAction(
      createPreparedDesignAction(undefined, async () => {
        // Cancel after the final acknowledged creation member, before selection and
        // delivery. Current canonical membership decides when to inject cancellation.
        if (
          firstDesign.entries.every((entry) =>
            core.getElementMetadata(entry.descriptor.id)
          )
        ) {
          controller.abort()
        }
      })
    )

    const execute = async (design: typeof firstDesign, signal: AbortSignal) => {
      const runtime = createAiAgentRuntime({
        provider: {
          requestActionBatch: async () => ({
            batchId: 'part',
            actions: [
              {
                id: 'apply',
                name: action.name,
                arguments: {
                  design: deliverPreparedDesign(design)
                },
                summary: 'Apply retained part'
              }
            ]
          })
        },
        actionDefinitions: [action],
        contextProvider: { getContext: async () => ({}) },
        permissionPolicy: { evaluate: () => 'allow' },
        confirmationHandler: { confirm: async () => true },
        transactionRunner: createAiTransactionRunner()
      })

      try {
        return await runtime.run({ intent: 'Apply retained part', signal })
      } finally {
        await runtime.dispose()
      }
    }

    try {
      const cancelled = await execute(firstDesign, controller.signal)

      expect(cancelled).toMatchObject({
        status: 'cancelled',
        transaction: { status: 'committed' },
        actionResults: [
          {
            result: {
              compositionId: firstDesign.rootId,
              appliedElementCount: firstDesign.entries.length,
              plannedElementCount: firstDesign.entries.length,
              appliedRange: { start: 0, end: firstDesign.entries.length }
            }
          }
        ]
      })
      const retained = snapshot()
      const acknowledgedIds = create.mock.calls.flatMap(([entries]) =>
        entries.map((entry) => entry.id)
      )

      expect(acknowledgedIds).toEqual(
        firstDesign.entries.map((entry) => entry.descriptor.id)
      )
      expect(factory.getUndoHistoryDepth()).toBe(1)

      // A complete acknowledged partition authorizes existing retained-source
      // continuation. A merely partial member would not authorize this selection.
      const repair = {
        draftId,
        partition: 1,
        continueFromArtifact: first.artifactId
      }
      const next = await session.prepareAsync(
        session.repairDraft(repair),
        freshSignal(),
        repair
      )
      const remaining = session.resolve(next.artifactId)

      expect(next.review).toEqual(first.review)
      const callsBeforeRecovery = create.mock.calls.length
      const recovered = await execute(remaining, freshSignal())

      expect(recovered, JSON.stringify(recovered)).toMatchObject({
        status: 'executed'
      })
      const createdOnRecovery = create.mock.calls
        .slice(callsBeforeRecovery)
        .flatMap(([entries]) => entries.map((entry) => entry.id))

      expect(createdOnRecovery).toEqual(
        remaining.entries.slice(1).map((entry) => entry.descriptor.id)
      )
      expect(createdOnRecovery.some((id) => acknowledgedIds.includes(id))).toBe(
        false
      )
      const complete = snapshot()
      const callsAfterRecovery = create.mock.calls.length
      const duplicate = await execute(remaining, freshSignal())

      expect(duplicate.status).toBe('failed')
      expect(create).toHaveBeenCalledTimes(callsAfterRecovery)
      expect(snapshot()).toEqual(complete)
      expect(Object.keys(complete.sceneTree.elements)).toHaveLength(2003)
      expect(complete.sceneTree.elements.workspace).toMatchObject({
        children: [firstDesign.rootId]
      })
      expect(factory.getUndoHistoryDepth()).toBe(2)
      await factory.undo()
      expect(snapshot()).toEqual(retained)
      await factory.undo()
      expect(snapshot()).toEqual(initial)
      await factory.redo()
      expect(snapshot()).toEqual(retained)
      await factory.redo()
      expect(snapshot()).toEqual(complete)
      await Promise.resolve()
      stop()

      const persisted = await persistPublications(initial, publications)

      expect(persisted).toEqual(complete)
      core.load(initial)
      factory.transact.reset()
      let echoes = 0
      const unlisten = core.subscribeToSharedPublication(() => echoes++)

      try {
        for (const publication of publications) {
          await core.applyRemoteCanonicalChangeSlices({
            origin: publication.origin,
            slices: readDocumentPublicationSlices(publication) as Parameters<
              typeof core.applyRemoteCanonicalChangeSlices
            >[0]['slices']
          })
        }

        await Promise.resolve()
        expect(snapshot()).toEqual(complete)
        expect(factory.getUndoHistoryDepth()).toBe(0)
        expect(echoes).toBe(0)
      } finally {
        unlisten()
      }

      core.load(persisted)
      expect(snapshot()).toEqual(complete)

      // Same owner and prepared artifacts without interruption form the canonical
      // oracle for final geometry, fills, membership and painter order.
      core.load(initial)
      expect((await execute(firstDesign, freshSignal())).status).toBe(
        'executed'
      )
      expect((await execute(remaining, freshSignal())).status).toBe('executed')
      expect(snapshot()).toEqual(complete)
    } finally {
      stop()
      create.mockRestore()
      core.load(initial)
    }
  },
  30000
)

it('applies descriptive brief capacity through the main dispatcher into one real Core root', async () => {
  core.load({
    version: '1.0.0',
    props: {},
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
          children: []
        }
      }
    }
  })
  const action = observeAiAction(
    createPreparedDesignAction(undefined, async () => undefined)
  )
  const review = observeAiAction(createDesignReviewAction())
  const actions = JSON.parse(JSON.stringify([action, review]))
  const session = createDesignPreparationSession(
    undefined,
    undefined,
    undefined,
    2000
  )
  const designs = createLocalDesignTools(actions, session)
  const batches: string[][] = []
  const operations = createLocalOperationTools(
    actions,
    designs,
    async (batch) => {
      batches.push(batch.actions.map((action) => action.name))
      const runtime = createAiAgentRuntime({
        provider: { requestActionBatch: async () => batch },
        actionDefinitions: [action, review],
        contextProvider: { getContext: async () => ({}) },
        permissionPolicy: { evaluate: () => 'allow' },
        confirmationHandler: { confirm: async () => true },
        transactionRunner: createAiTransactionRunner()
      })

      try {
        const receipt = await runtime.run({
          intent: 'Apply independent panels',
          signal: new AbortController().signal
        })

        expect(receipt.status).toBe('executed')

        return { context: {}, actionResults: receipt.actionResults ?? [] }
      } finally {
        await runtime.dispose()
      }
    }
  )
  const main = createLocalDesignWorkflow(designs, operations)
  const reply = await invokeLocalTool(
    main,
    main.definitions[0],
    {
      draft: {
        type: 'group',
        name: 'Independent panels',
        key: 'root',
        brief: {
          intent: 'Repeat facade panels',
          viewpoint: 'Oblique',
          sources: ['User dimensions'],
          assumptions: ['Finish provisional'],
          checks: []
        },
        projection: {
          azimuth: 30,
          elevation: 25,
          scale: 1,
          originX: 0,
          originY: 0
        },
        children: [
          {
            type: 'pattern',
            key: 'panels',
            name: 'Panels',
            origin: { x: 0, y: 0, z: 0 },
            axes: [{ count: 2000, step: { x: 2, y: 0, z: 0 } }],
            members: [
              {
                type: 'projected-face',
                key: 'face',
                name: 'Panel',
                fill: '#80a0b0',
                vertices: [
                  { x: 0, y: 0, z: 0 },
                  { x: 1, y: 0, z: 0 },
                  { x: 1, y: 0, z: 2 }
                ]
              }
            ]
          }
        ]
      },
      inspection: 'defer'
    },
    new AbortController().signal
  )
  const result = JSON.parse(reply.text)

  expect(reply.outcome.status, reply.text).toBe('success')
  // Deferred inspection does not add a mechanical approval requirement.
  for (const part of result.parts) {
    expect(part).toMatchObject({
      applicable: true,
      completedSteps: ['prepare_design', 'apply_prepared_design']
    })
    expect(part.actionResults).toHaveLength(1)
    expect(part.actionResults[0]).toMatchObject({
      actionName: action.name,
      result: {
        status: 'complete',
        compositionId: expect.any(String)
      }
    })
  }

  expect(result.measurementIssues).toBeUndefined()
  expect(reply.outcome).toMatchObject({
    status: 'success',
    settlement: 'completed'
  })
  expect(result.parts).toHaveLength(2)
  expect(batches.flat().filter((name) => name === action.name)).toHaveLength(2)
  expect(batches.flat().filter((name) => name === review.name)).toHaveLength(0)
  const saved = projectedSnapshot()

  expect(Object.keys(saved.sceneTree.elements)).toHaveLength(2002)
  const workspace = saved.sceneTree.elements.workspace

  if (!('children' in workspace)) {
    throw new Error('The saved workspace must preserve container children')
  }

  expect(workspace.children).toHaveLength(1)
  const root = saved.sceneTree.elements[workspace.children[0]]

  if (!('children' in root)) {
    throw new Error('The applied root must remain a serialized container')
  }

  expect(root.children).toHaveLength(2000)
  expect(new Set(root.children).size).toBe(2000)
  expect(factory.getUndoHistoryDepth()).toBe(2)
  core.load(saved)
  expect(projectedSnapshot()).toEqual(saved)
})

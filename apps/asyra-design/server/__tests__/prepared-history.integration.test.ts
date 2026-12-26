import { deepStrictEqual } from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import nonplanar from './fixtures/recorded-101/nonplanar-recovery-20261026.json'
import { createLocalDesignWorkflow } from '../local-design-workflow'
import { expect, it, vi } from 'vitest'
import { createLocalDesignTools } from '../local-design-tools'
import {
  createDesignPreparationSession,
  prepareDesign,
  prepareDesignAsync
} from '../design-preparation'
import { AiDesignToolIds } from '../../src/constants/ai-design'
import { createLocalOperationTools } from '../local-operation-tools'
import type { AiActionBatch, AiBatchReceipt } from '@asyra/ai-agent-runtime'
import { readPreparedFixture } from './prepared-delivery-fixture'

const fixture = readPreparedFixture()

async function verifyPreparedDeliveryHistory(
  scenario: 'initial-history' | 'repaired-history'
) {
  vi.resetModules()
  let phaseStartedAt = performance.now()

  const recordPhase = (phase: string) => {
    const completedAt = performance.now()

    console.info(
      JSON.stringify({
        measurement: 'prepared-delivery-owner-phase',
        phase,
        durationMs: completedAt - phaseStartedAt
      })
    )
    phaseStartedAt = completedAt
  }

  vi.stubGlobal('window', {})
  const { default: core } = await import('@asyra/core')
  const { default: factory } = await import('@asyra/factory')
  const { applyPreset, PresetDefaults, PresetProfiles } =
    await import('@asyra/preset')
  const { createPreparedDesignAction } =
    await import('../../src/ai/design-actions')
  const { createAiTransactionRunner } = await import('../../src/ai/transaction')
  const { createAiAgentRuntime, createAiToolContract } =
    await import('@asyra/ai-agent-runtime')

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
  core.load({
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
          children: [],
          visible: true,
          lock: false
        }
      }
    }
  })
  const initial = await core.save()
  const uiSnapshots: string[][] = []
  const uiSubscription = core
    .getUIPropertySubject<string[]>('flattenedElementIds')
    ?.subscribe((ids) => {
      if (ids.length) {
        uiSnapshots.push(ids)
      }
    })
  const action = createPreparedDesignAction(undefined, async () => undefined)
  const definitions = [createAiToolContract(action)]
  const compile = vi.fn<typeof prepareDesignAsync>(
    (signal, input, _identity, ...rest) =>
      prepareDesignAsync(signal, input, fixture.source.identity, ...rest)
  )
  const designs = createLocalDesignTools(
    definitions,
    createDesignPreparationSession(prepareDesign, compile)
  )
  let receipt: AiBatchReceipt | undefined
  let pending: AiActionBatch
  const runtime = createAiAgentRuntime({
    provider: {
      requestActionBatch: async (_input, options) => {
        receipt = await options.executeBatch?.(pending)

        return { batchId: 'report', actions: [] }
      }
    },
    actionDefinitions: [action],
    contextProvider: { getContext: async () => ({}) },
    permissionPolicy: { evaluate: () => 'allow' },
    confirmationHandler: { confirm: async () => true },
    transactionRunner: createAiTransactionRunner()
  })
  const dispatch = vi.fn(async (batch: AiActionBatch) => {
    pending = JSON.parse(JSON.stringify(batch))
    await runtime.run({
      intent: 'Apply prepared drawing',
      signal: new AbortController().signal
    })
    if (!receipt) {
      throw new Error('Missing execution receipt')
    }

    return receipt
  })
  const operations = createLocalOperationTools(definitions, designs, dispatch)

  recordPhase('composition')
  try {
    const prepared = JSON.parse(
      await designs.call(
        'prepare_design',
        { draft: fixture.request.draft },
        new AbortController().signal
      )
    )

    recordPhase('preparation')
    const delivered = await operations.call(
      AiDesignToolIds.EXECUTE_DESIGN,
      {
        inspection: 'defer',
        operations: [
          {
            name: action.name,
            arguments: { artifactId: prepared.artifactId }
          }
        ]
      },
      new AbortController().signal
    )
    const view = JSON.parse(delivered).actionResults[0].result

    expect(view).toMatchObject({
      compositionId: fixture.prepared.design.rootId,
      appliedElementCount: fixture.prepared.design.entries.length
    })
    expect(view).not.toHaveProperty('keyToId')
    expect(view).not.toHaveProperty('roleToElementIds')
    expect(view).not.toHaveProperty('appliedElementIds')
    const [key, id] = Object.entries(fixture.prepared.design.keyToId)[1]

    expect(
      designs.resolveTargets({ artifactId: prepared.artifactId, keys: [key] })
    ).toEqual([id])
    recordPhase('dispatch')
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(compile).toHaveBeenCalledTimes(1)
    expect(receipt?.failure).toBeUndefined()
    expect(receipt?.actionResults[0].result).toMatchObject({
      status: 'complete',
      compositionId: fixture.prepared.design.rootId,
      keyToId: fixture.prepared.design.keyToId
    })
    const created = await core.save()
    const expectedIds = fixture.prepared.design.entries.map(
      (entry: { descriptor: { id: string } }) => entry.descriptor.id
    )
    const ownerResult = receipt?.actionResults[0].result as {
      timing: {
        sliceCount: number
        canonicalWork: { counters: Record<string, number> }
      }
    }
    const counters = ownerResult.timing.canonicalWork.counters

    expect(uiSnapshots).toHaveLength(ownerResult.timing.sliceCount)
    uiSnapshots.forEach((ids) =>
      expect(ids).toEqual(expectedIds.slice(0, ids.length))
    )
    expect(uiSnapshots.at(-1)).toEqual(expectedIds)
    expect(counters['ui-context-hierarchy-node-visit']).toBe(1)
    expect(counters['ui-context-hierarchy-append-entry']).toBe(
      expectedIds.length - 1
    )
    expect(counters['ui-context-sync-flattened-ids']).toBe(uiSnapshots.length)
    expect(counters['ui-context-flattened-identity-output']).toBe(
      uiSnapshots.reduce((sum, ids) => sum + ids.length, 0)
    )
    expect(counters['ui-context-flattened-identity-copy']).toBe(
      uiSnapshots.slice(0, -1).reduce((sum, ids) => sum + ids.length, 0)
    )
    console.info(
      JSON.stringify({
        measurement: 'ui-hierarchy-projection',
        entries: expectedIds.length,
        publications: uiSnapshots.length,
        rootCandidates: counters['ui-context-hierarchy-root-candidate'],
        fullTreeVisits: counters['ui-context-hierarchy-node-visit'],
        tailVisits: counters['ui-context-hierarchy-tail-visit'],
        appendEntries: counters['ui-context-hierarchy-append-entry'],
        immutableIdCopies: counters['ui-context-flattened-identity-copy'],
        publishedIds: counters['ui-context-flattened-identity-output']
      })
    )
    // Every published array remains a point-in-time value after later mutations.
    const savedSnapshots = uiSnapshots.map((ids) => [...ids])

    uiSubscription?.unsubscribe()
    expect(Object.keys(created.sceneTree.elements)).toHaveLength(
      fixture.prepared.design.entries.length + 1
    )
    expect(receipt?.actionResults[0].result).toMatchObject({
      appliedElementIds: fixture.prepared.design.entries.map(
        (entry: { descriptor: { id: string } }) => entry.descriptor.id
      ),
      roleToElementIds: Object.fromEntries(
        Object.entries(fixture.prepared.design.keyToId).map(([key, id]) => [
          key,
          [id]
        ])
      )
    })
    const children = new Map<string, string[]>()

    for (const entry of fixture.prepared.design.entries) {
      const parent = entry.parentId ?? 'workspace'
      const ids = children.get(parent) ?? []

      ids.push(entry.descriptor.id)
      children.set(parent, ids)
      expect(created.sceneTree.elements[entry.descriptor.id].parentId).toBe(
        parent
      )
    }

    for (const [parent, ids] of children) {
      expect(created.sceneTree.elements[parent].children).toEqual(ids)
    }

    // Exercise the exact comparison used below on real persisted records.
    const root = created.sceneTree.elements[fixture.prepared.design.rootId]
    const reordered = { ...root, children: [...root.children].reverse() }

    expect(root.children.length).toBeGreaterThan(1)
    expect(isDeepStrictEqual(reordered, root)).toBe(false)
    for (const property of ['position', 'fills'] as const) {
      const id = root.props[property]

      expect(id).toBeDefined()
      const value = created.props[id]

      expect(value).toBeDefined()
      // Keep every other record identical while corrupting geometry/material.
      expect(
        isDeepStrictEqual({ ...created.props, [id]: null }, created.props)
      ).toBe(false)
    }

    const propertyId = Object.keys(created.props)[0]
    const omitted = Object.fromEntries(
      Object.entries(created.props).filter(([id]) => id !== propertyId)
    )

    expect(isDeepStrictEqual(omitted, created.props)).toBe(false)
    recordPhase('geometry-and-receipts')
    expect(factory.getUndoHistoryDepth()).toBe(1)
    if (scenario === 'initial-history') {
      factory.undo()
      deepStrictEqual((await core.save()).sceneTree, initial.sceneTree)
      factory.redo()
      const restored = await core.save()

      deepStrictEqual(restored.props, created.props)
      deepStrictEqual(restored.sceneTree, created.sceneTree)
      recordPhase('undo-redo')
    }

    core.load(created)
    const reloaded = await core.save()

    deepStrictEqual(reloaded.props, created.props)
    deepStrictEqual(reloaded.sceneTree, created.sceneTree)
    expect(core.getUIProperty('flattenedElementIds')).toEqual(expectedIds)
    deepStrictEqual(uiSnapshots, savedSnapshots)
    recordPhase('reload')
    if (scenario === 'initial-history') {
      return
    }

    const recoveryDesigns = createLocalDesignTools(definitions)
    const recoveryOperations = createLocalOperationTools(
      definitions,
      recoveryDesigns,
      dispatch
    )
    const workflow = createLocalDesignWorkflow(
      recoveryDesigns,
      recoveryOperations
    )
    const signal = new AbortController().signal
    const rejected = JSON.parse(
      await workflow.call(
        AiDesignToolIds.PREPARE_AND_APPLY_DESIGN,
        {
          draft: {
            type: 'group',
            name: 'Additional fin',
            projection: nonplanar.projection,
            children: [nonplanar.face]
          },
          inspection: 'defer'
        },
        signal
      )
    )

    expect(rejected.settlement).toBe('not-started')
    expect(dispatch).toHaveBeenCalledTimes(1)
    deepStrictEqual(await core.save(), reloaded)
    recordPhase('rejected-recovery')
    const request = { ...rejected.repairGuide.arguments, inspection: 'defer' }

    request.repair.replacements[0].value = nonplanar.replacement
    const repaired = JSON.parse(
      await workflow.call(
        AiDesignToolIds.PREPARE_AND_APPLY_DESIGN,
        request,
        signal
      )
    )

    recordPhase('repair-dispatch')
    expect(repaired.failedStep).toBeUndefined()
    expect(dispatch).toHaveBeenCalledTimes(2)
    const withFin = await core.save()

    for (const id of expectedIds) {
      deepStrictEqual(
        withFin.sceneTree.elements[id],
        reloaded.sceneTree.elements[id]
      )
    }

    for (const [id, value] of Object.entries(reloaded.props)) {
      deepStrictEqual(withFin.props[id], value)
    }

    factory.undo()
    deepStrictEqual(await core.save(), reloaded)
    factory.redo()
    deepStrictEqual(await core.save(), withFin)
    core.load(withFin)
    deepStrictEqual(await core.save(), withFin)
    recordPhase('repaired-history-and-reload')
  } finally {
    uiSubscription?.unsubscribe()
    await runtime.dispose()
    vi.unstubAllGlobals()
  }
}

it('executes resolver delivery through the dispatcher and real Core with full receipts and durable history', async () => {
  await verifyPreparedDeliveryHistory('initial-history')
}, 0)

it('repairs resolver delivery after canonical reload with full receipts and durable history', async () => {
  await verifyPreparedDeliveryHistory('repaired-history')
}, 0)

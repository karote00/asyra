import { designPropertyTools } from './design-property-tools'
import { CommonApiInputError } from '../common-apis/common-api-input-error'
import { ElementPropertyInputError } from '@asyra/scene-tree'
import {
  AiActionInputError,
  runAiMutation,
  type AiActionDefinition
} from '@asyra/ai-agent-runtime'
import core from '../contexts'
import {
  elementApis,
  fillApis,
  strokeApis,
  selectionApis,
  hierarchyApis,
  viewportApis
} from '../common-apis'
import { basicApiContracts } from './basic-api-catalog'
import { toolSemantics } from './tool-contract'
import {
  describeBasicApiResult,
  basicApiResultSchema,
  basicApiDeliverySchema
} from './basic-api-results'
import { observeInspectionChanges } from '../common-apis/inspection-evidence'
import type { InspectionDependencyChange } from '../common-apis/inspection-dependencies'
import {
  retainedElementSetSchema,
  hasElementTargetSchema,
  isElementTargetSchema,
  type BasicApiContract,
  type BasicApiOwner
} from './basic-api-contracts'
import { operationInputIssue } from '@asyra/ai-agent-runtime/schema'
import { fitsReceiptPage, retainBulkReceipt } from './bulk-mutation-receipt'
import type { createRetainedDesignContext } from '../common-apis/retained-design-context'

interface MutationScopeSource {
  observe(listener: (change?: InspectionDependencyChange) => void): () => void
  resolve(id: string): 'live' | 'removed' | 'workspace'
}
const mutationScopeSource: MutationScopeSource = {
  observe: observeInspectionChanges,

  resolve: (id) => {
    if (id === core.getCurrentWorkspaceId()) {
      return 'workspace'
    }

    return core.getElementMetadata(id) ? 'live' : 'removed'
  }
}

type ApiOwners = Record<BasicApiOwner, object>

const owners = (): ApiOwners => ({
  core,
  element: elementApis,
  fill: fillApis,
  stroke: strokeApis,
  selection: selectionApis,
  hierarchy: hierarchyApis,
  viewport: viewportApis
})

const basicApiToolEffect = (effect: BasicApiContract['effect']) => {
  if (effect === 'read') {
    return 'read'
  }

  if (effect === 'prepare') {
    return 'prepare'
  }

  return 'mutation'
}

const basicApiResources = (effect: BasicApiContract['effect']) => {
  if (effect === 'prepare') {
    return ['request']
  }

  if (effect === 'viewport' || effect === 'selection') {
    return [effect]
  }

  return ['document']
}

const basicApiRevision = (contract: BasicApiContract): number => {
  if (['created-items', 'status-items'].includes(contract.result.kind)) {
    return 12
  }

  if (contract.result.valueSchema) {
    return 3
  }

  if (contract.result.kind === 'property-mutation') {
    return 9
  }

  if (contract.result.kind === 'mutation-receipt') {
    return 11
  }

  if (['change-flag', 'moves', 'removed'].includes(contract.result.kind)) {
    return 8
  }

  if (
    contract.effect === 'write' &&
    (['fill', 'stroke'].includes(contract.owner) ||
      (contract.owner === 'core' &&
        ['updateElementProperties', 'patchElementProperties'].includes(
          contract.method
        )))
  ) {
    return 7
  }

  if (
    ['grouped', 'ungrouped', 'moves', 'removed'].includes(contract.result.kind)
  ) {
    return 5
  }

  if (hasElementTargetSchema(contract.inputSchema)) {
    return 4
  }

  return ['write', 'delete'].includes(contract.effect) ? 3 : 2
}

/** Runtime owns permission, confirmation and the invocation-local mutation scope.
 * Backend admission validates the same contract. Never execute a model-supplied
 * method path: only these closed catalogue entries can produce an executor.
 */
export const createBasicApiActions = (
  getOwners: () => ApiOwners = owners,
  scopeSource: MutationScopeSource = mutationScopeSource,
  queries?: ReturnType<typeof createRetainedDesignContext>
): AiActionDefinition[] =>
  basicApiContracts.map((contract) => ({
    ...toolSemantics(
      basicApiResultSchema(contract),
      basicApiToolEffect(contract.effect),
      basicApiResources(contract.effect)
    ),
    partialOutputSchema: basicApiResultSchema(contract, true),
    ...(basicApiDeliverySchema(contract)
      ? {
          delivery: {
            path: '/modelResult',
            outputSchema: basicApiDeliverySchema(contract),
            receipt: { path: '/retained', owner: 'design-context' }
          }
        }
      : {}),
    revision: basicApiRevision(contract),
    composition: 'allowed',
    name: contract.name,
    description: contract.description,
    inputSchema: contract.inputSchema,

    execute: async (input, context) => {
      context.signal.throwIfAborted()
      const args = input as Record<string, unknown>
      const owner = getOwners()[contract.owner]
      const methodOwner =
        owner === core && Object.hasOwn(designPropertyTools, contract.method)
          ? designPropertyTools
          : owner
      const method = (methodOwner as Record<string, unknown>)[contract.method]

      if (typeof method !== 'function') {
        throw new Error(
          `Public API unavailable: ${contract.owner}.${contract.method}`
        )
      }

      let resolvedArgs = args

      const resolve = (value: unknown, schema: unknown): unknown => {
        if (!schema || typeof schema !== 'object') {
          return value
        }

        const shape = schema as Record<string, unknown>

        if (
          isElementTargetSchema(schema) &&
          value !== undefined &&
          !Array.isArray(value)
        ) {
          const issue = operationInputIssue(value, retainedElementSetSchema)

          if (issue) {
            throw new Error(issue)
          }

          if (!queries) {
            throw new Error('Retained targets unavailable.')
          }

          const reference = value as {
            snapshotId: string
            leaseId: string
            total: number
          }
          const snapshot = queries.get(
            reference.snapshotId,
            reference.leaseId,
            context.signal
          )

          if (
            snapshot.result.missingIds.length ||
            reference.total !== snapshot.orderedIds.length
          ) {
            throw new Error(
              'Retained targets are incomplete or have a different count.'
            )
          }

          return [...snapshot.orderedIds]
        }

        if (
          value &&
          typeof value === 'object' &&
          !Array.isArray(value) &&
          shape.properties
        ) {
          const properties = shape.properties as Record<string, unknown>
          const entries = Object.entries(value).map(
            ([key, child]) => [key, resolve(child, properties[key])] as const
          )

          return entries.every(
            ([key, child]) => child === (value as Record<string, unknown>)[key]
          )
            ? value
            : Object.fromEntries(entries)
        }

        return value
      }

      const call = () => {
        try {
          // Resolve only at admitted execution; semantic input diagnostics apply
          // to read and mutation owners alike, without changing settlement.
          resolvedArgs = resolve(args, contract.inputSchema) as Record<
            string,
            unknown
          >

          return Reflect.apply(
            method,
            methodOwner,
            contract.parameters.map((name) => resolvedArgs[name])
          )
        } catch (error) {
          if (error instanceof CommonApiInputError) {
            throw new AiActionInputError(error.message, error.details)
          }

          if (error instanceof ElementPropertyInputError) {
            throw new AiActionInputError(error.message, {
              elementId: error.elementId,
              propertyKey: error.propertyKey
            })
          }

          throw error
        }
      }

      const documentMutation = ['write', 'delete'].includes(contract.effect)
      const touched = new Set<string>()
      let complete = true
      let stop: (() => void) | undefined

      const mutate = () => {
        if (documentMutation) {
          // Start only after idle-boundary admission. Keep the listener through
          // synchronous transaction publication after this callback returns.
          stop = scopeSource.observe((change) => {
            if (!change) {
              complete = false

              return
            }

            for (const id of [
              ...change.elementIds,
              ...(change.parentIds ?? [])
            ]) {
              if (id) {
                touched.add(id)
              }
            }
          })
        }

        return call()
      }

      const finish = (value: unknown, atSettlement: boolean) => {
        const result = describeBasicApiResult(
          contract,
          value,
          resolvedArgs[contract.parameters[0]],
          resolvedArgs
        )

        if (!documentMutation) {
          return result
        }

        const elementIds: string[] = [],
          removedElementIds: string[] = []

        for (const id of touched) {
          try {
            const state = scopeSource.resolve(id)

            if (state === 'live') {
              elementIds.push(id)
            } else if (state === 'removed') {
              removedElementIds.push(id)
            }
          } catch {
            complete = false
          }
        }

        const receipt = {
          ...result,
          ...(atSettlement &&
          'code' in result &&
          result.code === 'OWNER_RESULT_INVALID'
            ? { settlement: 'completed' }
            : {}),
          mutationScope: { complete, elementIds, removedElementIds }
        }
        const kind = contract.result.kind

        if (kind === 'created-items' || kind === 'status-items') {
          const targets = resolvedArgs[contract.parameters[0]]

          // Invalid owner/alignment evidence follows its normal recovery contract.
          if (
            !Array.isArray(value) ||
            !Array.isArray(targets) ||
            value.length !== targets.length ||
            ('code' in result && result.code === 'OWNER_RESULT_INVALID') ||
            (kind === 'status-items' &&
              value.some(
                (status) =>
                  !['changed', 'unchanged', 'unavailable'].includes(status)
              ))
          ) {
            return receipt
          }

          if (fitsReceiptPage(receipt, value.length)) {
            return { ...receipt, modelResult: receipt }
          }

          let issueCount = 0,
            changedCount = 0,
            firstIssueIndex
          const ids: string[] = []

          for (const [index, item] of value.entries()) {
            if (
              kind === 'created-items'
                ? typeof item !== 'string' || !item
                : item === 'unavailable'
            ) {
              firstIssueIndex ??= index
              issueCount++
              continue
            }

            if (item === 'changed') {
              changedCount++
            }

            if (kind === 'created-items') {
              ids.push(item)
            } else {
              const target = targets[index]

              ids.push(typeof target === 'string' ? target : target.elementId)
            }
          }

          const summary = {
            status: receipt.status,
            ...(kind === 'created-items'
              ? { createdCount: ids.length, failedCount: issueCount }
              : {
                  changedCount,
                  unchangedCount: ids.length - changedCount,
                  unavailableCount: issueCount
                }),
            ...(firstIssueIndex === undefined ? {} : { firstIssueIndex }),
            ...('message' in result ? { message: result.message } : {}),
            ...('settlement' in receipt
              ? { settlement: receipt.settlement }
              : {})
          }

          return retainBulkReceipt(
            receipt,
            summary,
            ids,
            context.signal,
            atSettlement ? queries?.retainReceipt : undefined
          )
        }

        if (
          kind === 'mutation-receipt' &&
          'code' in result &&
          result.code === 'OWNER_RESULT_INVALID'
        ) {
          return {
            ...receipt,
            modelResult: {
              status: result.status,
              code: result.code,
              message: result.message,
              settlement: 'completed',
              ownerResult: result.value,
              mutationScope: {
                complete,
                elementCount: elementIds.length,
                removedElementCount: removedElementIds.length
              }
            }
          }
        }

        if (
          !basicApiDeliverySchema(contract) ||
          (kind !== 'mutation-receipt' &&
            !['complete', 'no-change'].includes(result.status))
        ) {
          return receipt
        }

        const structural = (value ?? {}) as Record<string, unknown>
        let count = 0

        if (kind === 'removed' && Array.isArray(structural.removed)) {
          count = structural.removed.length
        } else if (Array.isArray(structural.elementIds)) {
          count = structural.elementIds.length
        } else if (Array.isArray(structural.moves)) {
          count = structural.moves.length
        }

        const summary = {
          status: receipt.status,
          ...(kind === 'mutation-receipt'
            ? {
                ...('acceptedIds' in result
                  ? {
                      changed: result.changed,
                      acceptedCount: result.acceptedIds.length,
                      unavailableCount: result.unavailableIds.length
                    }
                  : {}),
                ...('settlement' in receipt
                  ? { settlement: receipt.settlement }
                  : {}),
                ...('code' in result ? { code: result.code } : {}),
                ...('message' in result ? { message: result.message } : {})
              }
            : {
                value: {
                  count,
                  ...(typeof structural.groupId === 'string'
                    ? { groupId: structural.groupId }
                    : {}),
                  ...(typeof structural.removed === 'boolean'
                    ? { removed: structural.removed }
                    : {})
                }
              }),
          mutationScope: {
            complete,
            elementCount: elementIds.length,
            removedElementCount: removedElementIds.length
          }
        }

        try {
          if (!atSettlement) {
            throw new Error(
              'The mutation executor did not report synchronous settlement.'
            )
          }

          if (!queries) {
            throw new Error('Retained mutation delivery is unavailable.')
          }

          let ids: string[] = []

          if (kind === 'grouped' || kind === 'ungrouped') {
            ids = structural.elementIds as string[]
          }

          if (kind === 'moves') {
            ids = (structural.moves as { elementId: string }[]).map(
              (item) => item.elementId
            )
          }

          if (kind === 'mutation-receipt' && 'acceptedIds' in result) {
            ids = result.acceptedIds
          }

          const retained = queries.retainReceipt(ids, receipt, context.signal)

          return { ...receipt, retained, modelResult: { ...summary, retained } }
        } catch (error) {
          const delivery = {
            status: 'unavailable',
            message: `${error instanceof Error ? error.message : 'Mutation delivery failed.'} The mutation already settled; do not replay it.`
          }

          return { ...receipt, delivery, modelResult: { ...summary, delivery } }
        }
      }

      let settledResult: ReturnType<typeof finish> | undefined

      try {
        const value = await (contract.effect === 'read' ||
        contract.effect === 'prepare' ||
        contract.effect === 'viewport'
          ? call()
          : runAiMutation(context, mutate, (value) => {
              stop?.()
              stop = undefined
              settledResult = finish(value, true)
            }))

        return settledResult ?? finish(value, false)
      } finally {
        stop?.()
      }
    }
  }))

import type { PropertyMutationReceipt } from '../types/property-mutation-receipt.js'
import type { PropsManager } from '@asyra/props-manager'
import type {
  SceneTree,
  ResolvedElementPropertyTargets,
  ElementPropertyTargetRequest
} from '@asyra/scene-tree'
import {
  applyPreparedPropertyIntent,
  type PropertyIntentApplyRequests
} from './property-intents.js'
import type { EVENT_OPTIONS } from '@asyra/utils'
import type {
  ElementPropertyAPIs,
  ElementPropertyPatchUpdate,
  ElementPropertyValuesUpdate
} from '../types/element-properties.js'

export type ElementPropertyRequests = PropertyIntentApplyRequests &
  Pick<
    SceneTree,
    'resolveElementPropertyTargets' | 'getElementPropertyRelations'
  > &
  Pick<PropsManager, 'prepareOwnerPropertyMutations'>

const freezeOrderedElementIds = (
  resolvedTargets: ResolvedElementPropertyTargets
): readonly string[] => Object.freeze([...resolvedTargets.orderedElementIds])

export const createElementPropertyAPIs = (
  requests: ElementPropertyRequests
): Pick<
  ElementPropertyAPIs,
  'updateElementProperties' | 'patchElementProperties'
> => {
  const applyResolvedTargets = (
    targetRequests: readonly ElementPropertyTargetRequest[],
    options?: EVENT_OPTIONS
  ): PropertyMutationReceipt => {
    if (targetRequests.length === 0) {
      return Object.freeze({ acceptedIds: Object.freeze([]), changed: false })
    }

    const resolvedTargets =
      requests.resolveElementPropertyTargets(targetRequests)
    const prepared = requests.prepareOwnerPropertyMutations(
      resolvedTargets.mutations.map((mutation, index) => {
        // Target admission already checked the active slot, property and
        // schema. Use the canonical relation index to check current ownership.
        const expected = resolvedTargets.relations[index]
        const owners = requests.getElementPropertyRelations(mutation.propertyId)
        const root =
          owners.length === 1
            ? owners[0]
            : owners.find(
                (owner) =>
                  owner.ownerElementId === expected.ownerElementId &&
                  owner.ownerPropertyName === expected.ownerPropertyName
              )

        if (
          !root ||
          root.componentId !== expected.componentId ||
          root.ownerElementType !== expected.ownerElementType ||
          root.ownerElementId !== expected.ownerElementId ||
          root.ownerPropertyName !== expected.ownerPropertyName
        ) {
          throw new Error('[Core] Missing canonical property relation')
        }

        return {
          target: { root, sharedRoot: owners.length > 1, path: [] },
          mutation
        }
      }),
      options
    )
    const changed = applyPreparedPropertyIntent(requests, prepared, options)

    return Object.freeze({
      acceptedIds: freezeOrderedElementIds(resolvedTargets),
      changed
    })
  }

  return {
    updateElementProperties(
      updates: readonly ElementPropertyValuesUpdate[],
      options?: EVENT_OPTIONS
    ) {
      return applyResolvedTargets(
        updates.map(({ elementId, values }) => ({
          kind: 'values',
          elementId,
          values
        })),
        options
      )
    },

    patchElementProperties(
      patches: readonly ElementPropertyPatchUpdate[],
      options?: EVENT_OPTIONS
    ) {
      return applyResolvedTargets(
        patches.map(({ elementId, values, records }) => ({
          kind: 'records',
          elementId,
          ...(values === undefined ? {} : { values }),
          records
        })),
        options
      )
    }
  }
}

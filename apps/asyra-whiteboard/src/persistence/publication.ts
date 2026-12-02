import {
  admitProperty,
  admitElement,
  identity,
  finiteData,
  record
} from '../domain/admission'
import {
  EventTypes,
  type CanonicalChange,
  type SharedPublication
} from '@asyra/core/contracts'
import {
  SCENE_TREE_ACTIONS,
  SharedDataChannelNames,
  type PropertyComponentRawData,
  type AddRemoveElementEntry,
  type SubtreeChange,
  type UpdateElementDataChange,
  type HierarchyMove
} from '@asyra/utils'
import {
  BOARD_PROPERTY,
  validatePatch,
  validateTitle,
  VALIDATORS
} from '../domain/model'

export function documentPublication(
  publication: SharedPublication
): SharedPublication | null {
  const slices = publication.slices
    .map((slice) => ({
      ...slice,
      batches: slice.batches.filter(
        (b) =>
          b.channel === SharedDataChannelNames.PROPS ||
          b.channel === SharedDataChannelNames.SCENE_TREE
      )
    }))
    .filter((slice) => slice.batches.length)

  if (!slices.length) {
    return null
  }

  return { ...publication, slices }
}

export function publicationChanges(
  publication: SharedPublication
): CanonicalChange[][] {
  if (!publication || !Array.isArray(publication.slices)) {
    throw new Error('Invalid document publication')
  }

  finiteData(publication)
  if (
    ![
      'action',
      'automation',
      'remote',
      'undo',
      'redo',
      'load-migration'
    ].includes(publication.origin)
  ) {
    throw new Error('Invalid publication origin')
  }

  return publication.slices.map((slice) => {
    if (!Array.isArray(slice.batches)) {
      throw new Error('Invalid publication slice')
    }

    const changes: CanonicalChange[] = []
    let pending: PropertyComponentRawData[] = []

    const flush = () => {
      if (pending.length) {
        changes.push({
          kind: 'property-components',
          updates: [],
          creations: pending
        })
        pending = []
      }
    }

    for (const batch of slice.batches) {
      if (!Array.isArray(batch.deliveries)) {
        throw new Error('Invalid publication batch')
      }

      if (
        ![
          SharedDataChannelNames.PROPS,
          SharedDataChannelNames.SCENE_TREE
        ].includes(batch.channel as never)
      ) {
        throw new Error('Unsupported publication channel')
      }

      for (const delivery of batch.deliveries) {
        if (!Array.isArray(delivery.orderedIds)) {
          throw new Error('Invalid delivery identities')
        }

        delivery.orderedIds.forEach(identity)
        const payload = delivery.payload as Record<string, unknown>

        if (!payload || typeof payload !== 'object') {
          throw new Error('Invalid publication payload')
        }

        if (batch.channel === SharedDataChannelNames.PROPS) {
          if (delivery.eventName === EventTypes.ADD_PROPERTY) {
            if (!Array.isArray(payload.data)) {
              throw new Error('Invalid property creation')
            }

            for (const component of payload.data as PropertyComponentRawData[]) {
              admitProperty(component)
              if (component.type === BOARD_PROPERTY) {
                const { id, type, ...fields } = component

                if (typeof id !== 'string' || !type) {
                  throw new Error('Invalid property identity')
                }

                validatePatch(fields)
              }

              pending.push(component)
            }
          } else if (delivery.eventName === EventTypes.UPDATE_PROPERTY) {
            flush()
            if (
              typeof payload.id !== 'string' ||
              typeof payload.key !== 'string'
            ) {
              throw new Error('Invalid property update')
            }

            identity(payload.id)
            if (payload.key === 'kind' || payload.key === 'nodeType') {
              throw new Error('Object kind is immutable')
            }

            if (Object.hasOwn(VALIDATORS, payload.key)) {
              validatePatch({ [payload.key]: payload.after })
            } else if (
              !['scaleX', 'scaleY'].includes(payload.key) ||
              payload.after !== 1
            ) {
              throw new Error('Unsupported property update')
            }

            if (payload.layer !== undefined) {
              throw new Error(
                'Layer updates are not supported by the board journal'
              )
            }

            changes.push({
              kind: 'property-components',
              updates: [
                {
                  propertyId: payload.id,
                  values: { [payload.key]: payload.after }
                }
              ]
            })
          } else if (delivery.eventName === EventTypes.REMOVE_PROPERTY) {
            flush()
            if (!Array.isArray(payload.data)) {
              throw new Error('Invalid property removal')
            }

            changes.push({
              kind: 'property-components',
              updates: [],
              removals: payload.data as PropertyComponentRawData[]
            })
          } else {
            throw new Error(
              `Unsupported property publication: ${delivery.eventName}`
            )
          }
        } else if (batch.channel === SharedDataChannelNames.SCENE_TREE) {
          if (
            delivery.eventName === EventTypes.ADD_ELEMENT ||
            delivery.eventName === EventTypes.ADD_ELEMENTS
          ) {
            const entries =
              delivery.eventName === EventTypes.ADD_ELEMENT
                ? [payload as unknown as AddRemoveElementEntry]
                : (payload.entries as AddRemoveElementEntry[])

            if (!Array.isArray(entries)) {
              throw new Error('Invalid element creation')
            }

            for (const entry of entries) {
              admitElement(entry.data)
              identity(entry.parentId)
              if (!Number.isSafeInteger(entry.index) || entry.index < 0) {
                throw new Error('Invalid insertion index')
              }
            }

            // Preserve property deliveries independently, as Design's canonical
            // adapter does. One delivery may contain several later scene owners.
            flush()
            changes.push({
              kind: 'element-creation',
              entries,
              properties: []
            })
          } else if (
            delivery.eventName === EventTypes.REMOVE_ELEMENT ||
            delivery.eventName === EventTypes.REMOVE_ELEMENTS
          ) {
            flush()
            const removals =
              delivery.eventName === EventTypes.REMOVE_ELEMENT
                ? [payload as unknown as AddRemoveElementEntry]
                : (payload.entries as AddRemoveElementEntry[])

            if (!Array.isArray(removals)) {
              throw new Error('Invalid element removal')
            }

            changes.push({ kind: 'element-removal', removals })
          } else if (delivery.eventName === EventTypes.CHANGE_SUBTREE) {
            const subtree = payload as unknown as SubtreeChange

            identity(subtree.elementId)
            if (
              !Array.isArray(subtree.removed) ||
              !Array.isArray(subtree.rootParentChildrenAfter)
            ) {
              throw new Error('Invalid subtree')
            }

            subtree.rootParentChildrenAfter.forEach(identity)
            for (const entry of subtree.removed) {
              identity(entry.elementId)
              identity(entry.parentId)
              admitElement(entry.data)
            }

            if (subtree.action === SCENE_TREE_ACTIONS.RESTORE_SUBTREE) {
              changes.push({
                kind: 'subtree-restore',
                sceneSnapshot: {
                  elementId: subtree.elementId,
                  removed: subtree.removed,
                  rootParentChildrenAfter: subtree.rootParentChildrenAfter
                },
                propsSnapshot: { components: pending }
              })
              pending = []
            } else if (subtree.action === SCENE_TREE_ACTIONS.REMOVE_SUBTREE) {
              flush()
              changes.push({ kind: 'subtree-removal', change: subtree })
            } else {
              throw new Error('Unsupported subtree change')
            }
          } else if (delivery.eventName === EventTypes.UPDATE_ELEMENT_DATA) {
            identity(payload.id)
            if (
              !Array.isArray(payload.changes) ||
              payload.changes.length !== 1
            ) {
              throw new Error('Invalid name change')
            }

            const change = record(payload.changes[0])

            if (change.key !== 'name') {
              throw new Error('Unsupported element metadata')
            }

            validateTitle(change.after)
            if (typeof change.before !== 'string') {
              throw new Error('Invalid previous name')
            }

            flush()
            changes.push({
              kind: 'element-data',
              changes: [payload as unknown as UpdateElementDataChange]
            })
          } else if (delivery.eventName === EventTypes.MOVE_ELEMENTS) {
            if (!Array.isArray(payload.moves)) {
              throw new Error('Invalid hierarchy moves')
            }

            for (const value of payload.moves) {
              const move = record(value)

              identity(move.elementId)
              for (const location of [
                record(move.before),
                record(move.after)
              ]) {
                identity(location.parentId)
                if (
                  !Number.isSafeInteger(location.index) ||
                  Number(location.index) < 0
                ) {
                  throw new Error('Invalid hierarchy index')
                }
              }
            }

            flush()
            changes.push({
              kind: 'hierarchy-moves',
              moves: payload.moves as HierarchyMove[]
            })
          } else {
            throw new Error(
              `Unsupported scene publication: ${delivery.eventName}`
            )
          }
        }
      }
    }

    flush()

    return changes
  })
}

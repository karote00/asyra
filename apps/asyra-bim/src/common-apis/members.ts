import {
  startTransaction,
  endTransaction,
  rollbackTransaction,
  EventTypes
} from '@asyra/reactive-events'
import { type Core } from '@asyra/core'
import {
  id,
  IDTypes,
  SCENE_TREE_ACTIONS,
  type ElementRawData,
  type MoveHierarchyRequest,
  type EVENT_OPTIONS,
  type PropertyComponentRawData
} from '@asyra/utils'
import {
  memberPropertyFields,
  memberPropertyAdmission,
  assertPosition,
  type MemberPropertyField,
  admitMember,
  MemberKeys,
  type Member
} from '../domain/member.js'
import {
  assertModelSize,
  ModelLimits,
  type PreparedMember
} from '../geometry/prepare.js'
import { assertMovable } from './member-movement.js'
import type { MemberGeometry } from '../render-layers/member-geometry.js'
import {
  MemberPropertyOwners,
  coordinateKeys,
  ownerValues,
  positionFields,
  type CoordinateKey,
  type MemberCoordinates
} from '../domain/member-properties.js'

import {
  fillKeys,
  fillFields,
  isFillColor,
  isFillOpacity,
  type FillFields
} from '../domain/fill.js'
type MemberEdit = Partial<Member & MemberCoordinates & FillFields>

export function createMemberCommands(core: Core, model: MemberGeometry) {
  const transaction = <T>(work: () => T) =>
    core.runTransaction(work, { failureKind: 'handler-error' })

  const assertUnlocked = (ids: readonly string[]) => {
    if (ids.some((id) => model.hierarchy.isLocked(id))) {
      throw new Error('The element or its parent is locked')
    }
  }

  const prepareEdit = (elementId: string, input: MemberEdit) => {
    if (!model.rows.has(elementId)) {
      throw new Error('Member is no longer available')
    }

    const entries = Object.entries(input)

    if (
      entries.some(
        ([key]) =>
          key !== 'name' &&
          !fillKeys.some((field) => field === key) &&
          !coordinateKeys.some((axis) => axis === key) &&
          !memberPropertyFields.includes(key as MemberPropertyField)
      )
    ) {
      throw new Error('Unsupported member field')
    }

    let rename: { before: string; after: string } | undefined

    if ('name' in input) {
      const name = input.name

      if (typeof name !== 'string' || !name.trim() || name.length > 200) {
        throw new Error('Invalid member name')
      }

      const before = model.hierarchy.rows.get(elementId)?.name

      if (before === undefined) {
        throw new Error('Member is no longer available')
      }

      if (before !== name) {
        rename = { before, after: name }
      }
    }

    const values = Object.fromEntries(
      entries
        .filter(([key]) => key !== 'name')
        .map(([key, value]) => {
          if (key === 'fillColor' || key === 'fillOpacity') {
            if ('fill' in input) {
              throw new Error('Ambiguous fill update')
            }

            if (key === 'fillColor' && isFillColor(value)) {
              return [key, value.toLowerCase()]
            }

            if (key === 'fillOpacity' && isFillOpacity(value)) {
              return [key, value]
            }

            throw new Error('Invalid fill value')
          }

          if (key === 'x' || key === 'y' || key === 'z') {
            if ('position' in input) {
              throw new Error('Ambiguous member coordinates')
            }

            return [key, value]
          }

          if (key === 'position') {
            assertPosition(value)

            return [key, value]
          }

          return [
            key,
            memberPropertyAdmission[key as MemberPropertyField](value)
          ]
        })
    ) as MemberEdit

    if (!rename && !Object.keys(values).length) {
      return
    }

    let triangleDelta = 0

    if (values.geometry || values.scale) {
      const previous = model.rows.get(elementId)

      if (!previous) {
        throw new Error('Missing member geometry')
      }

      // A complete editor input may carry the current shape unchanged.
      // Admission still runs. Only a different shape input needs a budget check.
      if (
        (input.geometry && input.geometry !== previous.member.geometry) ||
        (input.scale && input.scale !== previous.member.scale)
      ) {
        const prepared = model.preparation.prepare(
          {
            geometry: values.geometry ?? previous.member.geometry,
            scale: values.scale ?? previous.member.scale
          },
          previous.shapeInput
        )

        triangleDelta =
          (prepared.shape.indices.length - previous.shape.indices.length) / 3
      }
    }

    const { position, fill, ...other } = values

    return {
      elementId,
      rename,
      values: {
        ...other,
        ...(position && positionFields(position)),
        ...(fill && fillFields(fill))
      },
      triangleDelta
    }
  }

  let editing = false

  const commands = {
    moveHierarchy(request: MoveHierarchyRequest) {
      assertUnlocked([...request.elementIds, request.targetParentId])

      return transaction(() => core.moveElements(request))
    },

    metadata(
      id: string,
      values: { name?: string; lock?: boolean; visible?: boolean }
    ) {
      if (
        !model.hierarchy.rows.has(id) ||
        id === core.getCurrentWorkspaceId()
      ) {
        throw new Error('Element is unavailable')
      }

      if (values.name !== undefined) {
        assertUnlocked([id])
        if (!values.name.trim() || values.name.length > 200) {
          throw new Error('Invalid element name')
        }
      }

      return transaction(() => core.updateElementData(id, values))
    },

    beginEdit() {
      if (editing) {
        return
      }

      startTransaction()
      core.configureSharedDeliverySequence({
        mode: 'atomic',
        batchPublications: false,
        slices: []
      })
      editing = true
    },

    endEdit() {
      if (!editing) {
        return
      }

      editing = false
      endTransaction()
    },

    cancelEdit() {
      if (!editing) {
        return
      }

      editing = false
      rollbackTransaction()
    },

    move(elementIds: readonly string[], keys: readonly CoordinateKey[]) {
      for (const elementId of elementIds) {
        assertMovable(model, elementId)
      }

      if (!elementIds.length || !keys.length) {
        return
      }

      transaction(() => {
        const result = core.syncComputedToProperty(elementIds, keys)

        if (result.acceptedIds.length !== elementIds.length) {
          throw new Error('Member movement rejected')
        }
      })
    },

    add(
      inputs: readonly Member[],
      replace = false,
      parentId?: string
    ): readonly string[] {
      if (
        !Array.isArray(inputs) ||
        inputs.length + (replace ? 0 : model.rows.size) > ModelLimits.members
      ) {
        throw new Error(`Model exceeds ${ModelLimits.members} members`)
      }

      const admitted = Array.from(inputs, admitMember)
      const prepared: PreparedMember[] = []

      let triangles = replace ? 0 : model.triangleCount

      for (const member of admitted) {
        const receipt = model.preparation.prepare(member)

        prepared.push(receipt)
        triangles += receipt.shape.indices.length / 3
        assertModelSize(
          prepared.length + (replace ? 0 : model.rows.size),
          triangles
        )
      }

      const identities = prepared.map(() => ({
        element: id(MemberKeys.component),
        properties: Object.fromEntries(
          memberPropertyFields.map((key) => [key, id(IDTypes.PROPS)])
        ) as Record<MemberPropertyField, string>
      }))
      const workspace = parentId ?? core.getCurrentWorkspaceId()

      transaction(() => {
        if (replace) {
          core.removeSubtrees([...model.rows.keys()])
        }

        core.createElementsInParentFromCanonicalData(
          admitted.map((member, i) => ({
            id: identities[i].element,
            type: MemberKeys.component,
            name: member.name,
            parentId: workspace,
            visible: true,
            lock: false,
            props: Object.fromEntries(
              memberPropertyFields.map((key) => [
                MemberPropertyOwners[key].slot,
                identities[i].properties[key]
              ])
            )
          })) as unknown as ElementRawData[],
          admitted.flatMap((member, i) =>
            memberPropertyFields.map((key) => ({
              id: identities[i].properties[key],
              type: MemberPropertyOwners[key].type,
              ...ownerValues(key, member[key])
            }))
          ) as unknown as PropertyComponentRawData[],
          workspace,
          undefined,
          { sharedDelivery: 'immediate' }
        )
      })

      return Object.freeze(identities.map((value) => value.element))
    },

    edit(elementId: string, input: MemberEdit, options?: EVENT_OPTIONS): void {
      commands.editMany([{ id: elementId, values: input }], options)
    },

    editMany(
      updates: readonly { id: string; values: MemberEdit }[],
      options?: EVENT_OPTIONS
    ) {
      const ids = updates.map(({ id }) => id)

      if (new Set(ids).size !== ids.length) {
        throw new Error('Duplicate member edit identity')
      }

      assertUnlocked(ids)
      const prepared = updates
        .map(({ id, values }) => prepareEdit(id, values))
        .filter((entry) => entry !== undefined)

      if (!prepared.length) {
        return
      }

      if (
        prepared.some(({ values }) => 'geometry' in values || 'scale' in values)
      ) {
        assertModelSize(
          model.rows.size,
          model.triangleCount +
            prepared.reduce((sum, entry) => sum + entry.triangleDelta, 0)
        )
      }

      return transaction(() => {
        for (const { elementId, rename } of prepared) {
          if (rename) {
            core.applyElementDataChanges([
              {
                action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
                eventName: EventTypes.UPDATE_ELEMENT_DATA,
                id: elementId,
                changes: [{ key: 'name', ...rename }]
              }
            ])
          }
        }

        const properties = prepared
          .filter(({ values }) => Object.keys(values).length)
          .map(({ elementId, values }) => ({ elementId, values }))

        if (!properties.length) {
          return
        }

        const result = core.updateElementProperties(
          properties,
          options ??
            (editing
              ? {
                  sharedDelivery: 'immediate',
                  history: {
                    mode: 'replace-latest',
                    key: 'model.fill-picker:value'
                  }
                }
              : undefined)
        )

        if (result.acceptedIds.length !== properties.length) {
          throw new Error('Member edit rejected')
        }
      })
    },

    remove(input: string | readonly string[]): void {
      const ids = [...new Set(typeof input === 'string' ? [input] : input)]

      if (
        ids.some(
          (id) =>
            !model.hierarchy.rows.has(id) || id === core.getCurrentWorkspaceId()
        )
      ) {
        throw new Error('Member is no longer available')
      }

      assertUnlocked(ids)
      transaction(() => core.removeSubtrees(ids))
    }
  }

  return commands
}

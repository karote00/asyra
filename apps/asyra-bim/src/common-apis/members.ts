import {
  startTransaction,
  endTransaction,
  rollbackTransaction,
  runTransaction,
  EventTypes,
  type Core
} from '@asyra/core'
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
  admitPosition,
  memberPropertyFields,
  memberPropertyAdmission,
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
import type { ModelProjection } from '../derived-state/model.js'
import { MemberPropertyOwners } from '../domain/member-properties.js'
import { readMemberSource } from './member-source.js'

export function createMemberCommands(core: Core, model: ModelProjection) {
  const transaction = <T>(work: () => T) =>
    runTransaction(work, { failureKind: 'handler-error' })

  const assertUnlocked = (ids: readonly string[]) => {
    if (ids.some((id) => model.hierarchy.isLocked(id))) {
      throw new Error('The element or its parent is locked')
    }
  }

  const prepareEdit = (elementId: string, input: Partial<Member>) => {
    const previous = model.rows.get(elementId)

    if (!previous) {
      throw new Error('Member is no longer available')
    }

    const entries = Object.entries(input)

    if (
      entries.some(
        ([key]) =>
          key !== 'name' &&
          !memberPropertyFields.includes(key as MemberPropertyField)
      )
    ) {
      throw new Error('Unsupported member field')
    }

    const name = input.name ?? previous.member.name

    if (typeof name !== 'string' || !name.trim() || name.length > 200) {
      throw new Error('Invalid member name')
    }

    const fields = entries
      .filter(([key]) => key !== 'name')
      .map(([key]) => key as MemberPropertyField)
    const source = readMemberSource(core, [elementId], fields).get(elementId)
    const values = Object.fromEntries(
      entries
        .filter(
          ([key, value]) =>
            key !== 'name' &&
            value !== source?.[key as MemberPropertyField] &&
            JSON.stringify(value) !==
              JSON.stringify(source?.[key as MemberPropertyField])
        )
        .map(([key, value]) => [
          key,
          memberPropertyAdmission[key as MemberPropertyField](value)
        ])
    )

    if (name === previous.member.name && !Object.keys(values).length) {
      return
    }

    let triangleDelta = 0

    if ('geometry' in values || 'scale' in values) {
      const member = Object.freeze({
        ...previous.member,
        ...values,
        name
      }) as Member
      const prepared = model.preparation.prepare(member, previous)

      triangleDelta =
        (prepared.shape.indices.length - previous.shape.indices.length) / 3
    }

    return { elementId, previous, name, values, triangleDelta }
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

    move(positions: ReadonlyMap<string, readonly [number, number, number]>) {
      assertUnlocked([...positions.keys()])
      const source = readMemberSource(core, [...positions.keys()], ['position'])
      const updates = [...positions].flatMap(([elementId, position]) => {
        const previous = model.rows.get(elementId)

        if (!previous) {
          throw new Error('Member is no longer available')
        }

        const admitted = admitPosition(position)

        if (
          admitted.every(
            (value, axis) => value === source.get(elementId)?.position[axis]
          )
        ) {
          return []
        }

        return [{ elementId, values: { position: admitted } }]
      })

      if (!updates.length) {
        return
      }

      transaction(() => {
        const result = core.updateElementProperties(updates, {
          sharedDelivery: 'immediate',
          history: { mode: 'replace-latest', key: 'model.move:positions' }
        })

        if (result.acceptedIds.length !== updates.length) {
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
        throw new Error('Model exceeds 10000 members')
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
              [key]: member[key]
            }))
          ) as unknown as PropertyComponentRawData[],
          workspace,
          undefined,
          { sharedDelivery: 'immediate' }
        )
      })

      return Object.freeze(identities.map((value) => value.element))
    },

    edit(
      elementId: string,
      input: Partial<Member>,
      options?: EVENT_OPTIONS
    ): void {
      commands.editMany([{ id: elementId, values: input }], options)
    },

    editMany(
      updates: readonly { id: string; values: Partial<Member> }[],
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
        for (const { elementId, previous, name } of prepared) {
          if (name !== previous.member.name) {
            core.applyElementDataChanges([
              {
                action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
                eventName: EventTypes.UPDATE_ELEMENT_DATA,
                id: elementId,
                changes: [
                  { key: 'name', before: previous.member.name, after: name }
                ]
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

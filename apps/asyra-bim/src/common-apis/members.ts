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

export function createMemberCommands(core: Core, model: ModelProjection) {
  const transaction = <T>(work: () => T) =>
    runTransaction(work, { failureKind: 'handler-error' })

  let editing = false

  return {
    moveHierarchy(request: MoveHierarchyRequest) {
      return transaction(() => core.moveElements(request))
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
      const updates = [...positions].map(([elementId, position]) => {
        const previous = model.rows.get(elementId)

        if (!previous) {
          throw new Error('Member is no longer available')
        }

        return { elementId, values: { position: admitPosition(position) } }
      })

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

    add(inputs: readonly Member[], replace = false): readonly string[] {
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
        property: id(IDTypes.PROPS)
      }))
      const workspace = core.getCurrentWorkspaceId()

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
            props: { [MemberKeys.slot]: identities[i].property }
          })) as unknown as ElementRawData[],
          admitted.map(({ name: _name, ...data }, i) => ({
            id: identities[i].property,
            type: MemberKeys.property,
            ...data
          })) as unknown as PropertyComponentRawData[],
          workspace
        )
      })

      return Object.freeze(identities.map((value) => value.element))
    },

    edit(elementId: string, input: Partial<Member>): void {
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

      const values = Object.fromEntries(
        entries
          .filter(
            ([key, value]) =>
              key !== 'name' &&
              value !== previous.member[key as MemberPropertyField] &&
              JSON.stringify(value) !==
                JSON.stringify(previous.member[key as MemberPropertyField])
          )
          .map(([key, value]) => [
            key,
            memberPropertyAdmission[key as MemberPropertyField](value)
          ])
      )

      if (name === previous.member.name && !Object.keys(values).length) {
        return
      }

      if ('geometry' in values || 'deformation' in values) {
        const member = Object.freeze({
          ...previous.member,
          ...values,
          name
        }) as Member
        const prepared = model.preparation.prepare(member, previous)

        assertModelSize(
          model.rows.size,
          model.triangleCount +
            (prepared.shape.indices.length - previous.shape.indices.length) / 3
        )
      }

      transaction(() => {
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

        if (!Object.keys(values).length) {
          return
        }

        const result = core.updateElementProperties(
          [{ elementId, values }],
          editing
            ? {
                sharedDelivery: 'immediate',
                history: {
                  mode: 'replace-latest',
                  key: 'model.fill-picker:value'
                }
              }
            : undefined
        )

        if (!result.acceptedIds.includes(elementId)) {
          throw new Error('Member edit rejected')
        }
      })
    },

    remove(input: string | readonly string[]): void {
      const ids = [...new Set(typeof input === 'string' ? [input] : input)]

      if (ids.some((id) => !model.rows.has(id))) {
        throw new Error('Member is no longer available')
      }

      transaction(() => core.removeSubtrees(ids))
    }
  }
}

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
  type PropertyComponentRawData
} from '@asyra/utils'
import { admitMember, MemberKeys, type Member } from '../domain/member.js'
import {
  assertModelBudget,
  ModelLimits,
  type PreparedMember
} from '../geometry/prepare.js'
import type { ModelProjection } from '../derived-state/model.js'

export function createMemberCommands(core: Core, model: ModelProjection) {
  const transaction = <T>(work: () => T) =>
    runTransaction(work, { failureKind: 'handler-error' })

  let editing = false

  return {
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

        const { name: _name, ...data } = admitMember({
          ...previous.member,
          position
        })

        return { elementId, values: { data } }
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

      assertModelBudget(
        (function* () {
          if (!replace) {
            yield* model.rows.values()
          }

          for (const member of admitted) {
            const receipt = model.preparation.prepare(member)

            prepared.push(receipt)
            yield receipt
          }
        })()
      )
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
            data
          })) as unknown as PropertyComponentRawData[],
          workspace
        )
      })

      return Object.freeze(identities.map((value) => value.element))
    },

    edit(elementId: string, input: Member): void {
      const previous = model.rows.get(elementId)

      if (!previous) {
        throw new Error('Member is no longer available')
      }

      const member = admitMember(input)

      if (JSON.stringify(member) === JSON.stringify(previous.member)) {
        return
      }

      const prepared = model.preparation.prepare(member, previous)

      if (prepared.geometryKey !== previous.geometryKey) {
        assertModelBudget(
          [...model.rows.values()].map((row) =>
            row.id === elementId ? prepared : row
          )
        )
      }

      const { name, ...data } = member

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

        const result = core.updateElementProperties(
          [{ elementId, values: { data } }],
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

import { id, type ElementRawData } from '@asyra/utils'
import { runTransaction, type Core } from '@asyra/core'
import { MemberKeys } from '../domain/member.js'
import type { MemberGeometry } from '../render-layers/member-geometry.js'
import type { createMemberCommands } from './members.js'
import { readAuthoredMembers } from './member-source.js'

/** Hierarchy intent uses selected roots; geometry expansion never changes selection. */
export function selectedRoots(model: MemberGeometry, ids: readonly string[]) {
  const selected = new Set(ids)

  return [...selected].filter((id) => {
    let parent = model.hierarchy.rows.get(id)?.parentId

    while (parent) {
      if (selected.has(parent)) {
        return false
      }

      parent = model.hierarchy.rows.get(parent)?.parentId
    }

    return model.hierarchy.rows.has(id)
  })
}

export function createHierarchyCommands(
  core: Core,
  model: MemberGeometry,
  members: ReturnType<typeof createMemberCommands>
) {
  const roots = (ids: readonly string[]) => {
    const result = selectedRoots(model, ids)

    if (!result.length || result.includes(core.getCurrentWorkspaceId())) {
      throw new Error('Select editable elements')
    }

    for (const id of result) {
      let current: string | undefined = id

      while (current) {
        const row = core.getElementMetadata(current)

        if (row?.lock) {
          throw new Error('The element or its parent is locked')
        }

        current = row?.parentId
      }
    }

    return result
  }

  const createGroup = (parent: string, name = 'Group', index?: number) =>
    core.createElementsInParentFromCanonicalData(
      [
        {
          id: id(MemberKeys.group),
          type: MemberKeys.group,
          name,
          parentId: parent,
          visible: true,
          lock: false,
          props: {},
          children: []
        } as unknown as ElementRawData
      ],
      [],
      parent,
      index
    )[0]

  return {
    group(ids: readonly string[]) {
      const selected = roots(ids)
      const parent = model.hierarchy.rows.get(selected[0])?.parentId

      if (
        !parent ||
        selected.some((id) => model.hierarchy.rows.get(id)?.parentId !== parent)
      ) {
        throw new Error('Group elements within the same parent')
      }

      const siblings = model.hierarchy.rows.get(parent)?.children ?? []
      const ordered = siblings.filter((id) => selected.includes(id))

      return runTransaction(() => {
        const group = createGroup(parent, 'Group', siblings.indexOf(ordered[0]))

        core.moveElements({
          elementIds: ordered,
          targetParentId: group,
          targetIndex: 0
        })

        return group
      })
    },

    ungroup(ids: readonly string[]) {
      const selected = roots(ids)

      if (selected.some((id) => !model.hierarchy.rows.get(id)?.group)) {
        throw new Error('Select groups to ungroup')
      }

      return runTransaction(() => {
        const children: string[] = []

        for (const id of selected) {
          const row = model.hierarchy.rows.get(id)

          if (!row) {
            throw new Error('Group is unavailable')
          }

          const index =
            model.hierarchy.rows.get(row.parentId)?.children.indexOf(id) ?? -1

          if (index < 0) {
            throw new Error('Group parent is unavailable')
          }

          const ids = [...row.children]

          if (ids.length) {
            core.moveElements({
              elementIds: ids,
              targetParentId: row.parentId,
              targetIndex: index
            })
          }

          core.removeSubtrees([id])
          children.push(...ids)
        }

        return children
      })
    },

    duplicate(ids: readonly string[]) {
      const selected = roots(ids)

      const clone = (ids: readonly string[], parent: string): string[] => {
        const leafIds = ids.filter((id) => !model.hierarchy.rows.get(id)?.group)
        const authored = readAuthoredMembers(core, leafIds)
        const copies = members.add(
          leafIds.map((id) => {
            const member = authored.get(id)

            if (!member) {
              throw new Error('Member is unavailable')
            }

            return {
              ...member,
              name: `${member.name} - copy`,
              position: [
                member.position[0] + 2,
                member.position[1],
                member.position[2]
              ] as const
            }
          }),
          false,
          parent
        )
        const leafCopies = new Map(leafIds.map((id, i) => [id, copies[i]]))
        const result: string[] = []

        for (const id of ids) {
          const row = model.hierarchy.rows.get(id)

          if (!row) {
            throw new Error('Element is unavailable')
          }

          if (!row.group) {
            const copy = leafCopies.get(id)

            if (copy) {
              core.updateElementData(copy, {
                lock: row.lock === true,
                visible: row.visible !== false
              })
              result.push(copy)
            }
          } else {
            const copy = createGroup(parent, `${row.name} - copy`)

            result.push(copy)
            clone([...row.children], copy)
            core.updateElementData(copy, {
              lock: row.lock === true,
              visible: row.visible !== false
            })
          }
        }

        if (result.length) {
          core.moveElements({
            elementIds: result,
            targetParentId: parent,
            targetIndex:
              (model.hierarchy.rows.get(parent)?.children.length ??
                result.length) - result.length
          })
        }

        return result
      }

      return runTransaction(() => {
        const result: string[] = []
        const parents = new Map<string, string[]>()

        for (const id of selected) {
          const parent = model.hierarchy.rows.get(id)?.parentId

          if (!parent) {
            throw new Error('Element parent is unavailable')
          }

          parents.set(parent, [...(parents.get(parent) ?? []), id])
        }

        for (const [parent, ids] of parents) {
          result.push(...clone(ids, parent))
        }

        return result
      })
    }
  }
}

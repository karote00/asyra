import type { Core, CanonicalChange } from '@asyra/core'
import type { SharedPublication } from '@asyra/factory'
import { publicationChanges } from '../persistence/publication'

/** Ordered acknowledgement is idempotent; deletion wins over late field edits. */
export function admittedChanges(
  core: Core,
  publication: SharedPublication,
  own: boolean
): CanonicalChange[][] {
  const slices = publicationChanges(publication)
  const introducedProperties = new Set<string>(),
    introducedElements = new Set<string>()

  for (const slice of slices) {
    for (const change of slice) {
      if (change.kind === 'element-creation') {
        change.properties.forEach((property) =>
          introducedProperties.add(property.id)
        )
        change.entries.forEach((entry) => introducedElements.add(entry.data.id))
      }

      if (change.kind === 'property-components') {
        change.creations?.forEach((property) =>
          introducedProperties.add(property.id)
        )
      }
    }
  }

  const childLists = new Map<string, string[]>()
  const parents = new Map<string, string>()
  const names = new Map<string, string>()

  const children = (id: string): string[] => {
    let list = childLists.get(id)

    if (!list) {
      const data = core.getElementData(id)

      list =
        data && 'children' in data && Array.isArray(data.children)
          ? [...data.children]
          : []
      childLists.set(id, list)
    }

    return list
  }

  const move = (
    id: string,
    parentId: string,
    index: number
  ): CanonicalChange[] => {
    const beforeParent = parents.get(id) ?? core.getElementData(id)?.parentId

    if (
      !beforeParent ||
      (!core.getElementData(parentId) && !introducedElements.has(parentId))
    ) {
      return []
    }

    const source = children(beforeParent),
      beforeIndex = source.indexOf(id)

    if (beforeIndex < 0) {
      return []
    }

    source.splice(beforeIndex, 1)
    const target = children(parentId),
      afterIndex = Math.max(0, Math.min(index, target.length))

    target.splice(afterIndex, 0, id)
    parents.set(id, parentId)
    if (beforeParent === parentId && beforeIndex === afterIndex) {
      return []
    }

    return [
      {
        kind: 'hierarchy-moves',
        moves: [
          {
            elementId: id,
            before: { parentId: beforeParent, index: beforeIndex },
            after: { parentId, index: afterIndex }
          }
        ]
      }
    ]
  }

  return slices.map((slice) =>
    slice.flatMap((change): CanonicalChange[] => {
      if (change.kind === 'property-components') {
        const updates = change.updates
          .filter(
            (update) =>
              introducedProperties.has(update.propertyId) ||
              core.getPropertyOwnerElementIds([update.propertyId]).length > 0
          )
          .map((update) => {
            const values = { ...update.values }

            for (const key of ['start', 'end']) {
              const anchor = values[key] as { targetId?: string } | undefined

              if (
                anchor?.targetId &&
                !introducedElements.has(anchor.targetId) &&
                !core.getElementData(anchor.targetId)
              ) {
                values[key] = null
              }
            }

            return { ...update, values }
          })

        return [
          {
            ...change,
            updates,
            ...(own ? { creations: [], removals: [] } : {})
          }
        ]
      }

      if (change.kind === 'element-data') {
        if (
          change.changes.some(
            (value) => value.id !== core.getCurrentWorkspaceId()
          )
        ) {
          throw new Error('Only workspace names can be changed')
        }

        const changes = change.changes.flatMap((value) => {
          const before =
            names.get(value.id) ?? core.getElementData(value.id)?.name
          const field = value.changes[0]

          if (typeof before !== 'string' || !field) {
            throw new Error('Missing workspace name')
          }

          const after = field.after as string

          names.set(value.id, after)

          return before === after
            ? []
            : [{ ...value, changes: [{ ...field, before }] }]
        })

        return changes.length ? [{ kind: 'element-data', changes }] : []
      }

      if (change.kind === 'element-creation') {
        if (own) {
          return change.entries.flatMap((entry) =>
            move(entry.data.id, entry.parentId, entry.index)
          )
        }

        for (const entry of change.entries) {
          const list = children(entry.parentId)

          list.splice(Math.min(entry.index, list.length), 0, entry.data.id)
          parents.set(entry.data.id, entry.parentId)
          if ('children' in entry.data && Array.isArray(entry.data.children)) {
            childLists.set(entry.data.id, [...entry.data.children])
          }
        }

        return [change]
      }

      if (change.kind === 'element-removal') {
        return [
          {
            ...change,
            removals: change.removals.filter((entry) =>
              Boolean(core.getElementData(entry.data.id))
            )
          }
        ]
      }

      if (
        change.kind === 'subtree-removal' &&
        !core.getElementData(change.change.elementId)
      ) {
        return []
      }

      if (
        change.kind === 'subtree-restore' &&
        own &&
        core.getElementData(change.sceneSnapshot.elementId)
      ) {
        return []
      }

      if (change.kind === 'hierarchy-moves') {
        return change.moves.flatMap((value) =>
          move(value.elementId, value.after.parentId, value.after.index)
        )
      }

      return [change]
    })
  )
}

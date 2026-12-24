import { EntityTypes } from '@asyra/utils'

interface TargetRow {
  parentId?: string | null
  type?: string
  lock?: boolean
  visible?: boolean
}

/** Both callers supply a live, acyclic document hierarchy. */
export function resolveCanvasMember(
  id: string,
  read: (id: string) => TargetRow | undefined,
  scope: ReadonlySet<string>,
  deep: boolean,
  ancestors?: Map<string, string | null>
): string | null {
  const row = read(id)

  if (
    !row ||
    row.lock ||
    row.visible === false ||
    !row.parentId ||
    (deep && row.type === EntityTypes.GROUP)
  ) {
    return null
  }

  if (scope.has(row.parentId)) {
    return id
  }

  const parentId = row.parentId
  let result = ancestors?.get(parentId)

  if (result === undefined) {
    let parent: string | null = parentId

    result = null
    while (parent) {
      const ancestor: TargetRow | undefined = read(parent)

      if (
        !ancestor ||
        ancestor.lock ||
        ancestor.visible === false ||
        !ancestor.parentId
      ) {
        break
      }

      if (scope.has(ancestor.parentId)) {
        result = parent
        break
      }

      parent = ancestor.parentId
    }

    ancestors?.set(parentId, result)
  }

  return deep && result ? id : result
}

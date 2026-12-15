interface SelectionRow {
  readonly parentId?: string | null
  /** Defined only on groups eligible for automatic selection. */
  readonly groupSize?: number
}

type ReadSelectionRow = (id: string) => SelectionRow | undefined

/** A gesture targets identities. Covered rows are presentation, never extra targets. */
export function normalizeGroupSelection(
  ids: readonly string[],
  read: ReadSelectionRow,
  preferredGroup?: string
): string[] {
  if (ids.length < 2) {
    return [...ids]
  }

  const roots = new Set(ids)
  const covered = new Set<string>()

  for (const id of roots) {
    let parent = read(id)?.parentId

    while (parent) {
      if (parent === preferredGroup && roots.has(parent)) {
        covered.add(id)
        break
      }

      if (roots.has(parent)) {
        covered.add(parent)
      }

      parent = read(parent)?.parentId
    }
  }

  for (const id of covered) {
    roots.delete(id)
  }

  // Propagate completed branches bottom up. Parent IDs and direct child
  // counts are sufficient, even when a large group is collapsed in the UI.
  const pending = [...roots]
  const counts = new Map<string, number>()
  const complete = new Set<string>()

  for (const id of pending) {
    const parent = read(id)?.parentId

    if (!parent) {
      continue
    }

    const size = read(parent)?.groupSize

    if (!size) {
      continue
    }

    const count = (counts.get(parent) ?? 0) + 1

    counts.set(parent, count)
    if (count === size) {
      complete.add(parent)
      pending.push(parent)
    }
  }

  if (!complete.size) {
    return [...roots]
  }

  const ordered = new Set<string>()

  for (const id of roots) {
    let root = id
    let parent = read(root)?.parentId

    while (parent && complete.has(parent)) {
      root = parent
      parent = read(root)?.parentId
    }

    ordered.add(root)
  }

  return [...ordered]
}

export type SelectionRelation = 'ancestor' | 'descendant'

/** Walk only selected paths and queried (typically virtualized) rows. */
export function groupSelectionRelations(
  selected: ReadonlySet<string>,
  read: ReadSelectionRow
) {
  const ancestors = new Set<string>()

  for (const id of selected) {
    let parent = read(id)?.parentId

    while (parent && !ancestors.has(parent)) {
      ancestors.add(parent)
      parent = read(parent)?.parentId
    }
  }

  return (id: string): SelectionRelation | undefined => {
    if (!selected.size || selected.has(id)) {
      return
    }

    if (ancestors.has(id)) {
      return 'ancestor'
    }

    let parent = read(id)?.parentId

    while (parent) {
      if (selected.has(parent)) {
        return 'descendant'
      }

      parent = read(parent)?.parentId
    }

    return
  }
}

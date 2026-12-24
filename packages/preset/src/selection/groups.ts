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

function selectedAncestors(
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

  return ancestors
}

/** Share one search budget across queries for the current hierarchy and membership. */
export function groupSelectionRelations(
  selected: ReadonlySet<string>,
  read: ReadSelectionRow,
  childrenOf?: (id: string) => readonly string[] | undefined
) {
  let remaining = selected.size
  let ancestors: Set<string> | undefined
  let containers: Map<string, boolean> | undefined

  function hasSelectedChild(id: string): boolean {
    if (ancestors) {
      return ancestors.has(id)
    }

    if (!childrenOf) {
      ancestors = selectedAncestors(selected, read)

      return ancestors.has(id)
    }

    const known = containers?.get(id)

    if (known !== undefined) {
      return known
    }

    const children = childrenOf(id)

    if (!children?.length) {
      return false
    }

    // Visit only the next child, even for a very wide collapsed container.
    // The explicit stack also supports deeply nested hierarchies.
    const stack = [{ children, next: 0 }]

    containers ??= new Map()
    while (stack.length) {
      const level = stack[stack.length - 1]

      if (level.next === level.children.length) {
        stack.pop()
        continue
      }

      if (!remaining) {
        ancestors = selectedAncestors(selected, read)
        containers = undefined

        return ancestors.has(id)
      }

      remaining--
      const child = level.children[level.next++]

      const cached = containers.get(child)

      if (selected.has(child) || cached) {
        containers.set(id, true)

        return true
      }

      if (cached === false) {
        continue
      }

      const nested = childrenOf(child)

      if (nested?.length) {
        stack.push({ children: nested, next: 0 })
      }
    }

    containers.set(id, false)

    return false
  }

  return (id: string): SelectionRelation | undefined => {
    if (!selected.size || selected.has(id)) {
      return
    }

    if (hasSelectedChild(id)) {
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

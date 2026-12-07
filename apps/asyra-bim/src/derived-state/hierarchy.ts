import type { Core } from '@asyra/core'
import { SCENE_TREE_ACTIONS, type SceneTreeChange } from '@asyra/utils'
import { MemberKeys } from '../domain/member.js'

export interface HierarchyRow {
  name: string
  lock?: boolean
  visible?: boolean
  parentId: string
  depth: number
  group: boolean
  children: string[]
  members: string[]
}

/** Read-only projection of canonical hierarchy for one document lifetime. */
export class HierarchyProjection {
  readonly rows = new Map<string, HierarchyRow>()

  readonly listeners = new Set<
    (
      ids: readonly string[],
      structure: boolean,
      flags?: readonly string[]
    ) => void
  >()

  private workspace = ''

  constructor(private readonly core: Core) {}

  get roots(): readonly string[] {
    return this.rows.get(this.workspace)?.children ?? []
  }

  reset(): void {
    this.rows.clear()
    this.workspace = this.core.getCurrentWorkspaceId()

    const visit = (id: string, depth: number): string[] => {
      const metadata = this.core.getElementMetadata(id)

      if (!metadata) {
        return []
      }

      const group = id === this.workspace || metadata.type === MemberKeys.group

      if (!group && metadata.type !== MemberKeys.component) {
        return []
      }

      const children = group
        ? [
            ...this.core.getElementChildren(
              id,
              0,
              Math.max(1, metadata.childCount)
            ).elementIds
          ]
        : []
      const row: HierarchyRow = {
        name: metadata.name,
        lock: metadata.lock,
        visible: metadata.visible,
        parentId: metadata.parentId ?? '',
        depth,
        group,
        children,
        members: []
      }

      this.rows.set(id, row)
      row.members = group
        ? children.flatMap((child) => visit(child, depth + 1))
        : [id]

      return row.members
    }

    visit(this.workspace, -1)
    this.listeners.forEach((listener) => listener([...this.rows.keys()], true))
  }

  apply(changes: readonly SceneTreeChange[]): void {
    const ids = new Set<string>()
    let structure = false
    const flags = new Set<string>()

    for (const change of changes) {
      if (change.action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA) {
        if (
          'changes' in change &&
          change.changes.some(({ key }) =>
            ['name', 'lock', 'visible'].includes(key)
          )
        ) {
          ids.add(change.id)
          if (
            change.changes.some(
              ({ key }) => key === 'lock' || key === 'visible'
            )
          ) {
            flags.add(change.id)
          }
        }

        continue
      }

      if ('entries' in change) {
        change.entries.forEach(({ data }) => ids.add(data.id))
      } else if ('removed' in change) {
        change.removed.forEach(({ elementId }) => ids.add(elementId))
      } else if ('moves' in change) {
        change.moves.forEach(({ elementId }) => {
          ids.add(elementId)
          flags.add(elementId)
        })
      } else if ('data' in change) {
        ids.add(change.data.id)
      } else {
        continue
      }

      structure = true
    }

    if (!ids.size) {
      return
    }

    const parents = new Set<string>()

    for (const id of ids) {
      const previous = this.rows.get(id)
      const metadata = this.core.getElementMetadata(id)

      if (!structure) {
        if (previous && metadata) {
          this.rows.set(id, {
            ...previous,
            name: metadata.name,
            lock: metadata.lock,
            visible: metadata.visible
          })
        }

        continue
      }

      if (previous?.parentId) {
        parents.add(previous.parentId)
      }

      if (!metadata) {
        this.rows.delete(id)
        continue
      }

      const group = metadata.type === MemberKeys.group

      if (!group && metadata.type !== MemberKeys.component) {
        continue
      }

      const parentId = metadata.parentId ?? this.workspace

      parents.add(parentId)
      if (group && !previous) {
        parents.add(id)
      }

      this.rows.set(id, {
        name: metadata.name,
        lock: metadata.lock,
        visible: metadata.visible,
        parentId,
        depth: previous?.depth ?? 0,
        group,
        children: previous?.children ?? [],
        members: previous?.members ?? (group ? [] : [id])
      })
    }

    if (structure) {
      const dirty = new Set<string>()

      for (const parent of parents) {
        const row = this.rows.get(parent)
        const metadata = this.core.getElementMetadata(parent)

        if (!row || !metadata) {
          continue
        }

        this.rows.set(parent, {
          ...row,
          children: [
            ...this.core.getElementChildren(
              parent,
              0,
              Math.max(1, metadata.childCount)
            ).elementIds
          ]
        })
        let ancestor: string | undefined = parent

        while (ancestor && !dirty.has(ancestor)) {
          dirty.add(ancestor)
          ancestor = this.rows.get(ancestor)?.parentId
        }
      }

      const depth = (id: string): number => {
        const row = this.rows.get(id)

        if (!row || id === this.workspace) {
          return -1
        }

        return depth(row.parentId) + 1
      }

      const relocate = (id: string) => {
        const row = this.rows.get(id)

        if (!row) {
          return
        }

        const next = depth(id)

        if (row.depth !== next) {
          this.rows.set(id, { ...row, depth: next })
          ids.add(id)
          row.children.forEach(relocate)
        }
      }

      ;[...ids].forEach(relocate)
      for (const id of [...dirty].sort((a, b) => depth(b) - depth(a))) {
        const row = this.rows.get(id)

        if (!row) {
          continue
        }

        this.rows.set(id, {
          ...row,
          members: row.children.flatMap(
            (child) => this.rows.get(child)?.members ?? []
          )
        })
        ids.add(id)
      }
    }

    const affected = new Set<string>()

    const visit = (id: string) => {
      if (affected.has(id)) {
        return
      }

      affected.add(id)
      this.rows.get(id)?.children.forEach(visit)
    }

    for (const id of flags) {
      visit(id)
    }

    this.listeners.forEach((listener) =>
      listener([...new Set([...ids, ...affected])], structure, [...affected])
    )
  }

  isLocked(id: string): boolean {
    let current: string | undefined = id

    while (current) {
      const row = this.rows.get(current)

      if (row?.lock) {
        return true
      }

      current = row?.parentId
    }

    return false
  }

  isVisible(id: string): boolean {
    let current: string | undefined = id

    while (current) {
      const row = this.rows.get(current)

      if (row?.visible === false) {
        return false
      }

      current = row?.parentId
    }

    return true
  }

  dispose(): void {
    this.listeners.clear()
    this.rows.clear()
  }
}

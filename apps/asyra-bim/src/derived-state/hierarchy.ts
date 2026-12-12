import { EventTypes, type Core } from '@asyra/core'
import {
  subscribeToAppliedEventBatches,
  type SceneTreeChangedEvent
} from '@asyra/reactive-events'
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

  private readonly locked = new Set<string>()

  private readonly hidden = new Set<string>()

  constructor(private readonly core: Core) {}

  private subscription?: ReturnType<typeof subscribeToAppliedEventBatches>

  get members(): readonly string[] {
    return this.rows.get(this.workspace)?.members ?? []
  }

  connect() {
    if (this.subscription) {
      throw new Error('Hierarchy already connected')
    }

    const { projectionOwner } = this.core.getPresetDependencies().sceneTree

    this.subscription = subscribeToAppliedEventBatches((events) => {
      for (const event of events) {
        if (event.type !== EventTypes.SCENE_TREE_CHANGED) {
          continue
        }

        const { payload } = event as SceneTreeChangedEvent

        if (payload.projectionOwner === projectionOwner) {
          this.apply(payload.changes)
        }
      }
    })
  }

  get roots(): readonly string[] {
    return this.rows.get(this.workspace)?.children ?? []
  }

  reset(): void {
    this.rows.clear()
    this.locked.clear()
    this.hidden.clear()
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
      this.updateFlags(id, row)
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
    const admittedFlags = new Set<string>()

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
        this.locked.delete(id)
        this.hidden.delete(id)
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
      admittedFlags.add(id)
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

    this.refreshFlags([...flags, ...admittedFlags])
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

  private updateFlags(id: string, row: HierarchyRow): void {
    if (row.lock || this.locked.has(row.parentId)) {
      this.locked.add(id)
    } else {
      this.locked.delete(id)
    }

    if (row.visible === false || this.hidden.has(row.parentId)) {
      this.hidden.add(id)
    } else {
      this.hidden.delete(id)
    }
  }

  private refreshFlags(roots: string[]): void {
    roots.sort(
      (a, b) =>
        (this.rows.get(a)?.depth ?? -1) - (this.rows.get(b)?.depth ?? -1)
    )
    const visited = new Set<string>()

    const visit = (id: string) => {
      if (visited.has(id)) {
        return
      }

      visited.add(id)
      const row = this.rows.get(id)

      if (row) {
        this.updateFlags(id, row)
        row.children.forEach(visit)
      }
    }

    roots.forEach(visit)
  }

  isLocked(id: string): boolean {
    return this.locked.has(id)
  }

  isVisible(id: string): boolean {
    return !this.hidden.has(id)
  }

  dispose(): void {
    this.subscription?.unsubscribe()
    this.subscription = undefined
    this.listeners.clear()
    this.rows.clear()
    this.locked.clear()
    this.hidden.clear()
  }
}

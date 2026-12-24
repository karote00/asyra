import {
  SCENE_TREE_ACTIONS as Actions,
  type ComputedAttrs,
  type AddRemoveElementChange,
  type AddRemoveElementsChange,
  type MoveElementsChange,
  type SceneTreeChange,
  type SubtreeChange,
  type UpdateElementBatchChange,
  type UpdateElementChange,
  type UpdateElementDataChange,
  type UpdateElementPatchChange
} from '@asyra/utils'
import type { PropertyComputeContext } from './property-registry.js'
import type { UIContext } from './ui-context.js'

type InvalidateDerived = (key: string) => readonly string[] | undefined

/** Source-owned references. Resolving input never transfers mutation ownership. */
export interface ComputedProjectionSource {
  resolve(id: string): ComputedAttrs | undefined
  /** Bind a derived row without adding its input dependencies to the selection. */
  project?(
    id: string,
    value: ComputedAttrs,
    track: (inputId: string, invalidate: InvalidateDerived) => void
  ): ComputedAttrs
  /** Defined children expand containers; an empty array represents an empty container. */
  children?(id: string): readonly string[] | undefined
  parent?(id: string): string | undefined
}

/** UI Context owns the selected input lifetime and dependency dispatch. */
export class ComputedProjection {
  private context: PropertyComputeContext = {
    selectedIds: new Set(),
    elements: []
  }

  private dependencies = new Set<string>()

  private metadataDependencies = new Set<string>()

  private derived = new Map<string, Set<InvalidateDerived>>()

  private disposed = false

  // During replay only the union of dependency keys survives between owner batches.
  private readonly dirty = new Map<string, Set<string>>()

  private readonly stopRegistrations: () => void

  constructor(
    private readonly ui: UIContext,
    private readonly source: ComputedProjectionSource
  ) {
    this.stopRegistrations = ui.registry.onSelectionPropertyRegistered(
      (key) => {
        if (this.context.selectedIds.size) {
          ui.recomputeProperties([key], this.context)
        }
      }
    )
  }

  select(selectedIds: Set<string>): void {
    if (this.disposed) {
      return
    }

    this.context = { selectedIds, elements: [] }
    this.refresh()
  }

  /** Membership/load/rebinding starts a new input lifetime; ordinary edits do not. */
  refresh(): void {
    if (this.disposed) {
      return
    }

    this.dirty.clear()
    this.dependencies.clear()
    this.metadataDependencies.clear()
    this.derived.clear()
    const elements: ComputedAttrs[] = []

    const track = (id: string, invalidate: InvalidateDerived) => {
      let listeners = this.derived.get(id)

      if (!listeners) {
        this.derived.set(id, (listeners = new Set()))
      }

      listeners.add(invalidate)
    }

    const visit = (id: string): void => {
      if (this.dependencies.has(id)) {
        return
      }

      this.dependencies.add(id)
      let parent = this.source.parent?.(id)

      while (parent && !this.metadataDependencies.has(parent)) {
        this.metadataDependencies.add(parent)
        parent = this.source.parent?.(parent)
      }

      const children = this.source.children?.(id)

      if (children) {
        children.forEach(visit)
      } else {
        const value = this.source.resolve(id)

        if (value) {
          elements.push(this.source.project?.(id, value, track) ?? value)
        }
      }
    }

    this.context.selectedIds.forEach(visit)
    this.context = { selectedIds: this.context.selectedIds, elements }
    this.ui.recomputeSelectionProperties(this.context)
  }

  private affectsSelectionInput(change: SceneTreeChange): boolean {
    const depends = (id: string) =>
      this.dependencies.has(id) || this.derived.has(id)

    const affected = (id: string, parentId?: string) =>
      depends(id) ||
      this.metadataDependencies.has(id) ||
      (parentId !== undefined && depends(parentId))

    switch (change.action) {
      case Actions.ADD_ELEMENT:
      case Actions.REMOVE_ELEMENT: {
        const { data, parentId } = change as AddRemoveElementChange

        return affected(data.id, parentId ?? data.parentId)
      }

      case Actions.ADD_ELEMENTS:
      case Actions.REMOVE_ELEMENTS:
        return (change as AddRemoveElementsChange).entries.some(
          ({ data, parentId }) => affected(data.id, parentId)
        )

      case Actions.MOVE_ELEMENTS:
        return (change as MoveElementsChange).moves.some(
          ({ elementId, before, after }) =>
            affected(elementId, before.parentId) || depends(after.parentId)
        )

      case Actions.REMOVE_SUBTREE:
      case Actions.RESTORE_SUBTREE:
        return (change as SubtreeChange).removed.some(
          ({ elementId, parentId }) => affected(elementId, parentId)
        )

      default:
        return false
    }
  }

  /** The owner has already established identical changed keys on every row. */
  invalidateUpdateBatch(
    changes: readonly UpdateElementBatchChange[],
    keys: readonly string[]
  ): void {
    if (this.disposed) {
      return
    }

    if (this.derived.size) {
      this.invalidate(changes)

      return
    }

    if (changes.some((change) => this.dependencies.has(change.id))) {
      const action = Actions.UPDATE_ELEMENT_COMPUTED_DATA
      let changed = this.dirty.get(action)

      if (!changed) {
        this.dirty.set(action, (changed = new Set()))
      }

      for (const key of keys) {
        changed.add(key)
      }
    }
  }

  apply(changes: readonly SceneTreeChange[]): void {
    this.invalidate(changes)
    this.flush()
  }

  invalidate(changes: readonly SceneTreeChange[]): void {
    if (this.disposed || changes.length === 0) {
      return
    }

    const fields = this.dirty
    let refresh = false

    let derived: Set<InvalidateDerived> | undefined
    let includeDirect = true

    const add = (action: string, key: string): void => {
      let keys = fields.get(action)

      if (!keys) {
        fields.set(action, (keys = new Set()))
      }

      if (!derived || includeDirect) {
        keys.add(key)
      }

      if (derived && action === Actions.UPDATE_ELEMENT_COMPUTED_DATA) {
        for (const invalidate of derived) {
          const keysToUpdate = invalidate(key)

          if (keysToUpdate) {
            for (const name of keysToUpdate) {
              keys.add(name)
            }
          }
        }
      }
    }

    for (const change of changes) {
      if (!('id' in change)) {
        refresh ||= this.affectsSelectionInput(change)
        continue
      }

      const selected = this.dependencies.has(change.id)

      derived = this.derived.size ? this.derived.get(change.id) : undefined
      includeDirect = selected
      const metadata = change.action === Actions.UPDATE_ELEMENT_DATA

      if (
        !selected &&
        !derived &&
        !(metadata && this.metadataDependencies.has(change.id))
      ) {
        continue
      }

      switch (change.action) {
        case Actions.UPDATE_ELEMENT_COMPUTED_DATA:
          add(
            Actions.UPDATE_ELEMENT_COMPUTED_DATA,
            (change as UpdateElementChange).key
          )
          break
        case Actions.UPDATE_ELEMENT_COMPUTED_DATA_BATCH:
          for (const field of (change as UpdateElementBatchChange).changes) {
            add(Actions.UPDATE_ELEMENT_COMPUTED_DATA, field.key)
          }

          break
        case Actions.UPDATE_ELEMENT_COMPUTED_DATA_PATCH: {
          const { patch } = change as UpdateElementPatchChange

          for (const key of Object.keys(patch.values ?? {})) {
            add(Actions.UPDATE_ELEMENT_COMPUTED_DATA, key)
          }

          for (const key of Object.keys(patch.records ?? {})) {
            add(Actions.UPDATE_ELEMENT_COMPUTED_DATA, key)
          }

          break
        }

        case Actions.UPDATE_ELEMENT_DATA:
          for (const field of (change as UpdateElementDataChange).changes) {
            add(change.action, field.key)
          }

          break
        case Actions.UPDATE_ELEMENT_PROPERTY_BINDINGS:
          refresh = true
          break
      }
    }

    if (refresh) {
      this.refresh()

      return
    }
  }

  flush(): void {
    const fields = this.dirty

    if (!fields.size || this.disposed) {
      return
    }

    const keys: string[] = []

    for (const key of this.ui.registry.getAggregatePropertyKeys()) {
      const trigger = this.ui.registry.getRegistration(key)?.triggers

      if (!trigger) {
        continue
      }

      for (const [action, changed] of fields) {
        if (!changed.size || (trigger.action && trigger.action !== action)) {
          continue
        }

        const dependencies =
          trigger.keys ?? (trigger.key ? [trigger.key] : undefined)

        if (!dependencies || dependencies.some((field) => changed.has(field))) {
          keys.push(key)
          break
        }
      }
    }

    fields.clear()
    this.ui.recomputeProperties(keys, this.context)
  }

  dispose(): void {
    this.disposed = true
    this.stopRegistrations()
    this.dirty.clear()
    this.dependencies.clear()
    this.metadataDependencies.clear()
    this.derived.clear()
    this.context = { selectedIds: new Set(), elements: [] }
  }
}

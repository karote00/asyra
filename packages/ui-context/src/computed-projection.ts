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

/** Source-owned references. Resolving input never transfers mutation ownership. */
export interface ComputedProjectionSource {
  resolve(id: string): ComputedAttrs | undefined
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

  private disposed = false

  constructor(
    private readonly ui: UIContext,
    private readonly source: ComputedProjectionSource
  ) {}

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

    this.dependencies.clear()
    this.metadataDependencies.clear()
    const elements: ComputedAttrs[] = []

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
          elements.push(value)
        }
      }
    }

    this.context.selectedIds.forEach(visit)
    this.context = { selectedIds: this.context.selectedIds, elements }
    this.ui.recomputeSelectionProperties(this.context)
  }

  private affectsSelectionInput(change: SceneTreeChange): boolean {
    const affected = (id: string, parentId?: string) =>
      this.dependencies.has(id) ||
      this.metadataDependencies.has(id) ||
      (parentId !== undefined && this.dependencies.has(parentId))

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
            affected(elementId, before.parentId) ||
            this.dependencies.has(after.parentId)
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

  apply(changes: readonly SceneTreeChange[]): void {
    if (this.disposed || changes.length === 0) {
      return
    }

    const fields = new Map<string, Set<string>>()
    let refresh = false

    const add = (action: string, key: string): void => {
      let keys = fields.get(action)

      if (!keys) {
        fields.set(action, (keys = new Set()))
      }

      keys.add(key)
    }

    for (const change of changes) {
      if (!('id' in change)) {
        refresh ||= this.affectsSelectionInput(change)
        continue
      }

      const selected = this.dependencies.has(change.id)
      const metadata = change.action === Actions.UPDATE_ELEMENT_DATA

      if (
        !selected &&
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

    const keys: string[] = []

    for (const key of this.ui.registry.getAggregatePropertyKeys()) {
      const trigger = this.ui.registry.getRegistration(key)?.triggers

      if (!trigger) {
        continue
      }

      for (const [action, changed] of fields) {
        if (trigger.action && trigger.action !== action) {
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

    this.ui.recomputeProperties(keys, this.context)
  }

  dispose(): void {
    this.disposed = true
    this.dependencies.clear()
    this.metadataDependencies.clear()
    this.context = { selectedIds: new Set(), elements: [] }
  }
}

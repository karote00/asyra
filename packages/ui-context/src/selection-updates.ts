import {
  SCENE_TREE_ACTIONS as Actions,
  type AddRemoveElementChange,
  type AddRemoveElementsChange,
  type MoveElementsChange,
  type SceneTreeChange,
  type SelectionDelta,
  type SubtreeChange,
  type UpdateElementBatchChange,
  type UpdateElementChange,
  type UpdateElementDataChange,
  type UpdateElementPatchChange
} from '@asyra/utils'
import type { PropertyComputeContext } from './property-registry.js'
import type { SelectionAggregates, UIContext } from './ui-context.js'

type InvalidateDerived = (key: string) => readonly string[] | undefined

function invalidateDependents(
  listeners: Set<InvalidateDerived>,
  key: string,
  changed: Set<string>
) {
  for (const invalidate of listeners) {
    const targets = invalidate(key)

    if (targets) {
      for (const name of targets) {
        changed.add(name)
      }
    }
  }
}

/** UI Context owns the selected input lifetime and dependency dispatch. */
export type BindSelection = (
  ids: Set<string>,
  track: (id: string, invalidate: InvalidateDerived) => void
) => PropertyComputeContext

export class SelectionUpdates {
  private context: PropertyComputeContext = {
    selectedIds: new Set(),
    elements: []
  }

  protected dependencies: ReadonlySet<string> = new Set()

  protected metadataDependencies = new Set<string>()

  private derived = new Map<string, Set<InvalidateDerived>>()

  // Uniform rows can be reordered in place. Keep only the recipient for
  // the last ID at each slot, never a row, value or dirty field.
  private readonly routedIds: string[] = []

  private readonly routedListeners: (Set<InvalidateDerived> | undefined)[] = []

  private readonly aggregates: SelectionAggregates = new Map()

  private disposed = false

  // During replay only the union of dependency keys survives between owner batches.
  private readonly dirty = new Map<string, Set<string>>()

  private readonly stopRegistrations: () => void

  constructor(
    private readonly ui: UIContext,
    private readonly bind: BindSelection
  ) {
    this.stopRegistrations = ui.registry.onSelectionPropertyRegistered(
      (key) => {
        if (this.context.selectedIds.size) {
          ui.recomputeProperties([key], this.context, this.aggregates)
        }
      }
    )
  }

  select(selectedIds: Set<string>, delta?: SelectionDelta): void {
    if (this.disposed) {
      return
    }

    if (
      this.dirty.size ||
      this.derived.size ||
      delta?.previous !== this.context.selectedIds ||
      delta.current !== selectedIds
    ) {
      this.aggregates.clear()
      delta = undefined
    }

    this.dirty.clear()
    this.dependencies = selectedIds
    this.metadataDependencies.clear()
    this.derived.clear()
    this.routedIds.length = this.routedListeners.length = 0

    const track = (id: string, invalidate: InvalidateDerived) => {
      let listeners = this.derived.get(id)

      if (!listeners) {
        this.derived.set(id, (listeners = new Set()))
        // A new input can turn an earlier miss into a live dependency.
        this.routedIds.length = this.routedListeners.length = 0
      }

      listeners.add(invalidate)
    }

    this.context = this.bind(selectedIds, track)
    this.ui.recomputeSelectionProperties(this.context, this.aggregates, delta)
  }

  refresh(): void {
    this.select(this.context.selectedIds)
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
    if (this.disposed || !keys.length) {
      return
    }

    // Direct inputs contribute a set of keys. Derived inputs still receive
    // every matching field in row order, including rows with both roles.
    const hasDerived = this.derived.size > 0
    let direct = false

    const { routedIds, routedListeners } = this

    if (routedIds.length > changes.length) {
      routedIds.length = routedListeners.length = changes.length
    }

    for (let i = 0; i < changes.length; i++) {
      const { id } = changes[i]
      const include: boolean = !direct && this.dependencies.has(id)

      if (hasDerived && routedIds[i] !== id) {
        routedIds[i] = id
        routedListeners[i] = this.derived.get(id)
      }

      const listeners = routedListeners[i]

      if (!include && !listeners) {
        continue
      }

      const changed = this.dirtyKeys(Actions.UPDATE_ELEMENT_COMPUTED_DATA)

      for (const key of keys) {
        if (include) {
          changed.add(key)
        }

        if (listeners) {
          invalidateDependents(listeners, key, changed)
        }
      }

      direct ||= include
      if (!hasDerived) {
        return
      }
    }
  }

  private dirtyKeys(action: string) {
    let keys = this.dirty.get(action)

    if (!keys) {
      keys = new Set<string>()
      this.dirty.set(action, keys)
    }

    return keys
  }

  apply(changes: readonly SceneTreeChange[]): void {
    this.invalidate(changes)
    this.flush()
  }

  invalidate(changes: readonly SceneTreeChange[]): void {
    if (this.disposed || changes.length === 0) {
      return
    }

    let refresh = false

    let derived: Set<InvalidateDerived> | undefined
    let includeDirect = true

    const add = (action: string, key: string): void => {
      const keys = this.dirtyKeys(action)

      if (!derived || includeDirect) {
        keys.add(key)
      }

      if (derived && action === Actions.UPDATE_ELEMENT_COMPUTED_DATA) {
        invalidateDependents(derived, key, keys)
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
    for (const key of keys) {
      this.aggregates.delete(key)
    }

    this.ui.recomputeProperties(keys, this.context)
  }

  dispose(): void {
    this.stopRegistrations()
    this.aggregates.clear()
    this.disposed = true
    this.dirty.clear()
    this.dependencies = new Set()
    this.metadataDependencies.clear()
    this.derived.clear()
    this.routedIds.length = this.routedListeners.length = 0
    this.context = { selectedIds: new Set(), elements: [] }
  }
}

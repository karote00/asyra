import { RankedSnapshot } from './ranked-snapshot.js'
import { RankedMembership } from './ranked-membership.js'
import {
  type RankedChanges,
  type EvnetOptions,
  type SelectionAction,
  type SelectionChannel
} from '@asyra/utils'
import type { SelectionChange, SelectionDelta } from '@asyra/utils'

export interface SelectionDefinition {
  selectionType: SelectionChannel
  selectAction: SelectionAction
  eventName: string
}

export default class BaseSelection {
  protected selectedIds: Set<string> = new Set()

  protected prevSelectedIds: Set<string> = new Set()

  changes: SelectionChange[] = []

  constructor(private readonly metadata: SelectionDefinition) {}

  private _updatePrevSelectedIds(): void {
    this.prevSelectedIds = new Set(this.selectedIds)
  }

  private hasSameSelection(nextIds: string[]): boolean {
    if (nextIds.length !== this.selectedIds.size) {
      return false
    }

    return nextIds.every((id) => this.selectedIds.has(id))
  }

  private replacePreview(current: Set<string>) {
    if (this.selectedIds instanceof RankedSnapshot) {
      this.selectedIds.retire()
    }

    this.prevSelectedIds = this.selectedIds
    this.selectedIds = current
  }

  /** Replace local membership without creating a transaction change. */
  preview(ids: readonly string[]): SelectionDelta | undefined {
    const previous = this.selectedIds
    const current = new Set(ids)
    const added: string[] = []

    for (const id of current) {
      if (!previous.has(id)) {
        added.push(id)
      }
    }

    if (!added.length && previous.size === current.size) {
      return
    }

    const removed: string[] = []

    if (current.size - added.length < previous.size) {
      for (const id of previous) {
        if (!current.has(id)) {
          removed.push(id)
        }
      }
    }

    this.replacePreview(current)

    return { previous, current, added, removed }
  }

  beginRankedPreview() {
    let membership: RankedMembership | undefined

    return (
      changes: RankedChanges,
      resolve: (id: string) => string | null,
      initialIds: readonly string[] = []
    ) => {
      if (changes.reset) {
        membership = new RankedMembership(initialIds)
      }

      if (!membership) {
        throw new Error('A ranked preview must start with a reset')
      }

      const delta = membership.apply(this.selectedIds, changes, resolve)

      if (delta) {
        this.replacePreview(delta.current)
      }

      return delta
    }
  }

  select(ids: string[], options?: EvnetOptions): void {
    if (this.hasSameSelection(ids)) {
      return
    }

    const before = [...this.getSelectedIds()]

    this._updatePrevSelectedIds()
    this.selectedIds = new Set(ids)
    this.addChange(this.metadata.selectAction, before, [...ids], options)
  }

  deselect(ids: string[], options?: EvnetOptions): void {
    const nextSelectedIds = new Set(this.selectedIds)

    ids.forEach((id) => {
      nextSelectedIds.delete(id)
    })
    if (
      nextSelectedIds.size === this.selectedIds.size &&
      [...nextSelectedIds].every((id) => this.selectedIds.has(id))
    ) {
      return
    }

    const before = [...this.getSelectedIds()]

    this._updatePrevSelectedIds()
    this.selectedIds = nextSelectedIds
    this.addChange(
      this.metadata.selectAction,
      before,
      [...this.selectedIds],
      options
    )
  }

  clear(options?: EvnetOptions): void {
    if (this.selectedIds.size === 0) {
      return
    }

    const before = [...this.getSelectedIds()]

    this._updatePrevSelectedIds()
    this.selectedIds.clear()
    this.addChange(this.metadata.selectAction, before, [], options)
  }

  /** Local preview consumers share the published view. Public reads retain a native Set. */
  getSelectedIds(view?: 'snapshot'): Set<string> {
    return !view && this.selectedIds instanceof RankedSnapshot
      ? this.selectedIds.native()
      : this.selectedIds
  }

  getPrevSelectedIds(): Set<string> {
    return this.prevSelectedIds instanceof RankedSnapshot
      ? this.prevSelectedIds.native()
      : this.prevSelectedIds
  }

  getSelectionType(): SelectionChannel {
    return this.metadata.selectionType
  }

  getSelectAction(): SelectionAction {
    return this.metadata.selectAction
  }

  getEventName(): string {
    return this.metadata.eventName
  }

  addChange(
    action: SelectionAction,
    before: string[],
    after: string[],
    options?: EvnetOptions
  ) {
    this.changes.push({
      selectionType: this.metadata.selectionType,
      action,
      eventName: this.metadata.eventName,
      before,
      after,
      options
    })
  }

  cleanChanges() {
    this.changes = []
  }

  dispose() {
    this.selectedIds.clear()
    this.prevSelectedIds.clear()
    this.changes = []
  }

  reset() {
    this.dispose()
  }
}

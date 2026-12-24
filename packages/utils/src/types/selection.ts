import type { MutationOptions } from './change.js'
import type { YjsChange } from './yjs.js'

export type SelectionChannel = string
export type SelectionAction = string

export interface SelectionChangePayload {
  selectionType: SelectionChannel
  action: SelectionAction
  eventName: string
  before: string[]
  after: string[]
  options?: MutationOptions
}

// Backward-compatible alias for existing integrations.
export type ElementSelectionChange = SelectionChangePayload
export type SelectionChange = SelectionChangePayload
export interface SelectionYjsChange extends YjsChange<SelectionChangePayload> {}

/** Local preview membership, valid for the matching selection instances only. */
export interface SelectionDelta {
  readonly previous: ReadonlySet<string>
  readonly current: ReadonlySet<string>
  /** Unique additions in current iteration order. */
  readonly added: readonly string[]
  readonly removed: readonly string[]
}

/** Changed input positions in a stable order. A reset starts a new sequence. */
export interface RankedChanges {
  readonly reset: boolean
  readonly added: readonly { readonly rank: number; readonly id: string }[]
  readonly removed: readonly number[]
}

import type { PropertyMutationReceipt } from './property-mutation-receipt.js'
import type { ElementPropertyIntentAPIs } from './property-intents.js'
import type { EVENT_OPTIONS } from '@asyra/utils'

export interface ElementPropertyValuesUpdate {
  readonly elementId: string
  readonly values: Readonly<Record<string, unknown>>
}

export type ElementPropertyRecordFields = Readonly<Record<string, unknown>> & {
  readonly id?: never
  readonly type?: never
}

export interface ElementPropertyRecordPatch {
  readonly key: string
  readonly set?: Readonly<Record<string, ElementPropertyRecordFields>>
  readonly remove?: readonly string[]
}

export interface ElementPropertyPatchUpdate {
  readonly elementId: string
  readonly values?: Readonly<Record<string, unknown>>
  readonly records: readonly ElementPropertyRecordPatch[]
}

export interface ElementPropertyAPIs extends ElementPropertyIntentAPIs {
  /** Write the requested live input fields through the ordinary property pipeline. */
  syncComputedToProperty: (
    elementIds: readonly string[],
    keys: readonly string[],
    options?: EVENT_OPTIONS
  ) => PropertyMutationReceipt
  updateElementProperties: (
    updates: readonly ElementPropertyValuesUpdate[],
    options?: EVENT_OPTIONS
  ) => PropertyMutationReceipt
  patchElementProperties: (
    patches: readonly ElementPropertyPatchUpdate[],
    options?: EVENT_OPTIONS
  ) => PropertyMutationReceipt
}

import { EventTypes } from '../types.js'
import type {
  EVENT_OPTIONS,
  SelectionChange,
  SelectionDelta
} from '@asyra/utils'

export interface SelectionIdsEvent {
  type: EventTypes
  payload: {
    after: string[]
  }
  options?: EVENT_OPTIONS
}

export type SelectElementsEvent = SelectionIdsEvent
export type SelectVectorPointsEvent = SelectionIdsEvent
export type SelectVectorSegmentsEvent = SelectionIdsEvent

export interface LocalSelectionChangedEvent {
  type: typeof EventTypes.LOCAL_SELECTION_CHANGED
  projectionOwner: symbol
  readonly delta?: SelectionDelta
  action: SelectionChange['action']
}

export type SelectionEvents =
  | LocalSelectionChangedEvent
  | SelectElementsEvent
  | SelectVectorPointsEvent
  | SelectVectorSegmentsEvent

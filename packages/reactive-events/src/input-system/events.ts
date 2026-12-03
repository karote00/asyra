import type { EventTypes } from '../types.js'

export interface SwitchInputSystemWatchedElementEvent {
  type: EventTypes
  payload: {
    watchedElement: HTMLElement
    request?: symbol
  }
}

export type InputSystemEvents = SwitchInputSystemWatchedElementEvent

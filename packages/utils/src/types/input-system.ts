import { PointerEventData } from './input.js'
import {
  type GestureKey,
  InputType,
  ModifierKey,
  PointerKey
} from '../constants/index.js'
import { ModifierKeys } from './key-state.js'

export type KeyboardKey = string

export type InputKey = KeyboardKey | ModifierKey | PointerKey

export type DetailType = Record<string, unknown>

export interface GestureInput {
  key: GestureKey
  phase: 'start' | 'update' | 'end' | 'trigger'
  /** Wheel describes a browser stream. Its physical device and contact count are unknown. */
  device: 'touch' | 'pen' | 'mouse' | 'wheel' | 'external'
  /** Zero when contact data is unavailable (wheel or external motion). */
  contacts: number
  /** Participating pointers in press order. Deltas are in client CSS pixels. */
  readonly points?: readonly {
    readonly pointerId: number
    readonly clientX: number
    readonly clientY: number
    readonly deltaX: number
    readonly deltaY: number
  }[]
  /** Elapsed time for this contact group or motion sample. */
  readonly durationMs?: number
  direction?: 'left' | 'right' | 'up' | 'down'
  /** Incremental distance ratio and clockwise angle in radians. */
  scale: number
  rotation: number
}

/** Ordered tokens are matched independently of the source-specific payload. */
export interface CustomInput {
  readonly type: InputType
  readonly keys: readonly string[]
  readonly data?: unknown
}

/** Completed motion in CSS pixels, positive right/down. */
export interface MotionInput {
  deltaX: number
  deltaY: number
  durationMs: number
  readonly data?: unknown
}

export type InputSource =
  | { readonly kind: 'keyboard'; readonly event: KeyboardEvent }
  | { readonly kind: 'mouse'; readonly event: MouseEvent }
  | {
      readonly kind: 'pointer'
      readonly event: PointerEvent
      readonly mouseEvent?: MouseEvent
    }
  | { readonly kind: 'wheel'; readonly event: WheelEvent }
  | { readonly kind: 'custom'; readonly input: CustomInput }
  | { readonly kind: 'motion'; readonly input: Readonly<MotionInput> }

export interface RawInputEvent {
  /** Borrowed original sample for callbacks. Omitted on synthetic cancellation and from enumeration. */
  readonly source?: InputSource
  gesture?: GestureInput
  type: InputType
  keys: KeyboardKey[]
  modifiers: ModifierKeys
  pointer: PointerEventData
  /** Present only for opt-in held keyboard registrations. */
  keyboard?: {
    phase: 'down' | 'up' | 'cancel'
    changedKey: KeyboardKey | null
    target: EventTarget | null
    repeat: boolean
    isComposing: boolean
  }
  detail?: DetailType
}

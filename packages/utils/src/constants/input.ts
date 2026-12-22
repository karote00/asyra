export enum ModifierKey {
  META = 'meta',
  CTRL = 'ctrl',
  ALT = 'alt',
  SHIFT = 'shift'
}

export const ModifierKeyList = [
  ModifierKey.META,
  ModifierKey.CTRL,
  ModifierKey.ALT,
  ModifierKey.SHIFT
]

export enum SpecialEvent {
  WHEEL = 'wheel'
}

export const ZOOM_SMOOTH_RATIO = 0.02

export const SpecialEventList = [SpecialEvent.WHEEL]

export enum InputField {
  INPUT = 'input',
  TEXT = 'text',
  TEXTAREA = 'textarea'
}

export const InputFieldsList = [
  InputField.INPUT,
  InputField.TEXT,
  InputField.TEXTAREA
]

export const InputType = {
  KEYBOARD: 'keyboard',
  POINTER: 'pointer',
  GESTURE: 'gesture',
  WHEEL: 'wheel'
} as const

export type InputType = string

export const GestureKey = {
  TAP: 'tap',
  DRAG_START: 'dragStart',
  DRAG: 'drag',
  DRAG_END: 'dragEnd',
  PAN_START: 'panStart',
  PAN: 'pan',
  PAN_END: 'panEnd',
  PINCH_START: 'pinchStart',
  PINCH: 'pinch',
  PINCH_END: 'pinchEnd',
  ROTATE_START: 'rotateStart',
  ROTATE: 'rotate',
  ROTATE_END: 'rotateEnd',
  SWIPE_LEFT: 'swipeLeft',
  SWIPE_RIGHT: 'swipeRight',
  SWIPE_UP: 'swipeUp',
  SWIPE_DOWN: 'swipeDown',
  LONG_PRESS: 'longPress'
} as const

export type GestureKey = (typeof GestureKey)[keyof typeof GestureKey]

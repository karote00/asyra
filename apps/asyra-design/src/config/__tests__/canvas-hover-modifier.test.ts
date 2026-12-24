// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  InputType,
  ModifierKey,
  MouseButton,
  type RawInputEvent
} from '@asyra/utils'
import { PresetSystemPropertyKeys } from '@asyra/preset'
import core from '../../contexts'
import { InputSystemEvents } from '../../constants'
import { keyCombinations } from '../key-combinations'

const pointerMove = (
  overrides: Partial<RawInputEvent> = {}
): RawInputEvent => ({
  type: InputType.POINTER,
  keys: [],
  modifiers: {
    [ModifierKey.META]: true,
    [ModifierKey.CTRL]: false,
    [ModifierKey.ALT]: false,
    [ModifierKey.SHIFT]: false
  },
  pointer: {
    clientX: 10,
    clientY: 20,
    deltaX: 0,
    deltaY: 0,
    deltaZ: 0,
    button: MouseButton.NONE
  },
  ...overrides
})

describe('canvas hover modifier snapshot', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('updates Meta and Ctrl from every mouse move before feature execution', () => {
    const setSystemProperty = vi
      .spyOn(core, 'setSystemProperty')
      .mockImplementation(() => undefined)

    vi.spyOn(core, 'getSystemProperty').mockReturnValue(undefined)

    keyCombinations[InputSystemEvents.INPUT_MOUSE_MOVE][0].callback(
      pointerMove()
    )

    expect(setSystemProperty).toHaveBeenCalledWith(
      PresetSystemPropertyKeys.KEY_META,
      true
    )
    expect(setSystemProperty).toHaveBeenCalledWith(
      PresetSystemPropertyKeys.KEY_CTRL,
      false
    )
  })
})

it('uses the press origin once per drag sample and publishes only changed fields', () => {
  const keys = PresetSystemPropertyKeys
  const fields = new Map<string, unknown>([[keys.HOVERED_ELEMENT_ID, null]])
  const get = vi
    .spyOn(core, 'getSystemProperty')
    .mockImplementation((key) => fields.get(key))
  const set = vi
    .spyOn(core, 'setSystemProperty')
    .mockImplementation((key, value) => {
      fields.set(key, value)
    })

  const sample = pointerMove()

  sample.pointer.button = MouseButton.LEFT
  try {
    keyCombinations[InputSystemEvents.INPUT_DRAG_START][0].callback(sample)
    expect(set).not.toHaveBeenCalledWith(keys.HOVERED_ELEMENT_ID, null)
    const origin = fields.get(keys.MOUSE_DRAG_START)

    expect(origin).toEqual({ x: 10, y: 20 })
    expect(get).not.toHaveBeenCalledWith(keys.MOUSE_DRAG_START)
    const move =
      keyCombinations[InputSystemEvents.INPUT_DRAG_UPDATE][0].callback

    sample.pointer.clientX = 20
    move(sample)
    expect(fields.get(keys.MOUSE_DRAGGING)).toBe(true)
    get.mockClear()
    set.mockClear()
    sample.pointer.clientY = 50
    move(sample)
    expect(
      get.mock.calls.filter(([key]) => key === keys.MOUSE_DRAG_START)
    ).toHaveLength(1)
    expect(get).not.toHaveBeenCalledWith(keys.MOUSE_BUTTON)
    expect(get).not.toHaveBeenCalledWith(keys.MOUSE_DOWN)
    expect(set.mock.calls).toEqual([
      [keys.MOUSE_POSITION, { x: 20, y: 50 }],
      [keys.MOUSE_DELTA, { x: 10, y: 30 }]
    ])
    expect(fields.get(keys.MOUSE_DRAG_START)).toBe(origin)
    set.mockClear()
    sample.modifiers.meta = false
    move(sample)
    expect(set.mock.calls).toEqual([[keys.KEY_META, false]])
    set.mockClear()
    keyCombinations[InputSystemEvents.INPUT_DRAG_END][0].callback(sample)
    expect(set.mock.calls).toEqual([
      [keys.MOUSE_DOWN, false],
      [keys.MOUSE_DRAGGING, false]
    ])
  } finally {
    vi.restoreAllMocks()
  }
})

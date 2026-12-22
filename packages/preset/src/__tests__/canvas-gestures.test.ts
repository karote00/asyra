// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { InputType, PointerKey, GestureKey } from '@asyra/utils'
import {
  cameraGestureCombinations,
  withCanvasGestures
} from '../events/canvas-gestures.js'

it('derives gesture alternatives from an existing session without mutating its pointer combinations', () => {
  const callback = vi.fn()
  const down = PointerKey.LEFT_MOUSE_DOWN

  const pointer = (...keys: PointerKey[]) => ({
    type: InputType.POINTER,
    keys,
    callback
  })

  const source = {
    'edit.end': [pointer(PointerKey.LEFT_MOUSE_UP)],
    'edit.update': [pointer(down, PointerKey.LEFT_MOUSE_MOVE)],
    'edit.start': [pointer(down)]
  }
  const mappings = withCanvasGestures(source, 'edit')

  expect(source['edit.start']).toHaveLength(1)
  expect(mappings['edit.start'].map((rule) => rule.keys)).toEqual([
    [down],
    [GestureKey.DRAG_START],
    [GestureKey.TAP]
  ])
  expect(Object.keys(mappings).indexOf('edit.start')).toBeLessThan(
    Object.keys(mappings).indexOf('edit.end')
  )
  expect(mappings['edit.end'].map((rule) => rule.keys)).toEqual([
    [PointerKey.LEFT_MOUSE_UP],
    [GestureKey.DRAG_END],
    [GestureKey.TAP]
  ])
  expect(mappings['edit.update']).toHaveLength(2)
  expect(mappings['edit.update'][1]).toMatchObject({
    type: InputType.GESTURE,
    keys: [GestureKey.DRAG],
    callback
  })
  expect(() =>
    withCanvasGestures({ ...source, 'edit.update': [] }, 'edit')
  ).toThrow('edit.update')
})

it('registers exactly one camera binding for each ordered transform', () => {
  const { PAN, PINCH, ROTATE } = GestureKey
  const callback = vi.fn()
  const mappings = cameraGestureCombinations(callback)

  expect(mappings.map((entry) => entry.keys)).toEqual([
    [PAN],
    [PINCH],
    [ROTATE],
    [PAN, PINCH],
    [PAN, ROTATE],
    [PINCH, ROTATE],
    [PAN, PINCH, ROTATE]
  ])
  for (const entry of mappings) {
    expect(entry).toEqual({
      type: InputType.GESTURE,
      keys: entry.keys,
      callback
    })
  }
})

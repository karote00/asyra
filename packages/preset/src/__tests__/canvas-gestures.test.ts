// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { InputType, PointerKey, GestureKey } from '@asyra/utils'
import { withCanvasGestures } from '../events/canvas-gestures.js'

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
    [GestureKey.DRAG],
    [GestureKey.TAP]
  ])
  expect(mappings['edit.end'][2].gesture?.priority).toBeLessThan(
    mappings['edit.start'][2].gesture?.priority ?? 0
  )
  expect(mappings['edit.update']).toHaveLength(2)
  expect(mappings['edit.update'][1]).toMatchObject({
    type: InputType.GESTURE,
    keys: [GestureKey.DRAG],
    gesture: { phase: 'update' },
    callback
  })
  expect(() =>
    withCanvasGestures({ ...source, 'edit.update': [] }, 'edit')
  ).toThrow('edit.update')
})

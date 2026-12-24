// @vitest-environment node
import { expect, it } from 'vitest'
import { InputType, PointerKey } from '@asyra/utils'
import { InputSystemRegistry } from '../registry.js'

it.each(['duplicate', 'invalid threshold'])(
  'rejects a batch with a late %s without leaking earlier registrations',
  (failure) => {
    const registry = new InputSystemRegistry()
    const down = { type: InputType.POINTER, keys: [PointerKey.LEFT_MOUSE_DOWN] }
    const original = [down]
    const batch = {
      'drag.start': [down],
      'drag.update': [{ ...down, dragThreshold: 5 }]
    }

    registry.register('existing', original)
    expect(() =>
      registry.registerKeyCombinations({
        ...batch,
        ...(failure === 'duplicate'
          ? { existing: [] }
          : { 'drag.end': [{ ...down, dragThreshold: -1 }] })
      })
    ).toThrow(failure === 'duplicate' ? /already registered/ : /threshold/)
    expect(registry.getEventNames()).toEqual(['existing'])
    expect(registry.getCombinations('existing')).toBe(original)
    registry.registerKeyCombinations(batch)
    expect(registry.getEventNames()).toEqual([
      'existing',
      'drag.start',
      'drag.update'
    ])
    registry.unregister('drag.start')
    registry.unregister('drag.update')
    expect(registry.getEventNames()).toEqual(['existing'])
  }
)

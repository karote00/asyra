import { expect, it } from 'vitest'
import type { ComputedAttrs, IProps } from '@asyra/utils'
import Computed from '../components/computed.js'

it('retains before and after values in computed detail notifications', () => {
  const computed = new Computed<ComputedAttrs & { position: number[] }>(
    'a',
    {} as IProps,
    []
  )
  const before = [0, 0, 0]
  const after = [1, 2, 3]

  computed.set('position', before)
  const changes: { before: unknown; after: unknown }[] = []

  computed.on((change) => changes.push(change))
  computed.set('position', after)
  expect(changes).toHaveLength(1)
  expect(changes[0].before).toBe(before)
  expect(changes[0].after).toBe(after)
  expect(computed.get('position')).toBe(after)
})

it('rechecks an admitted transition when a listener replaces its prior value', () => {
  const computed = new Computed<ComputedAttrs & { position: number[] }>(
    'a',
    {} as IProps,
    []
  )
  const before = [0, 0]
  const after = [1, 2]

  computed.set('position', before)
  const observations: unknown[] = []

  computed.on((change) => {
    if (change.key === 'rotation') {
      computed.set('position', [...after])
    }

    if (change.key === 'position') {
      observations.push(change.after)
    }
  })
  computed.set('rotation', 5)
  computed.applyValue('position', after, {
    owner: 'computed',
    key: 'position',
    before,
    after
  })
  expect(observations).toEqual([after])
  expect(computed.get('position')).toBe(after)
})

import { it, expect, vi } from 'vitest'
import type { Core } from '@asyra/core'
import { createDocumentStorage } from '../document'
import type { MemberGeometry } from '../../render-layers/member-geometry'

it('captures each save immediately and preserves write order when serialization resolves out of order', async () => {
  let revision = 1
  const resolve: ((value: unknown) => void)[] = []
  const core = {
    save: vi.fn(() => new Promise((r) => resolve.push(r)))
  } as unknown as Core
  const writes: string[] = [],
    ack: number[] = []
  const storage = createDocumentStorage(
    core,
    {} as MemberGeometry,
    {
      getItem: () => null,

      setItem: (_key, value) => writes.push(value)
    },
    () => true,
    () => revision,
    (r) => ack.push(r),
    () => undefined
  )
  const first = storage.save()

  revision = 2
  const second = storage.save()

  expect(core.save).toHaveBeenCalledTimes(2)
  resolve[1]({ marker: 2, props: {}, sceneTree: { elements: {} } })
  await Promise.resolve()
  await Promise.resolve()
  expect(writes).toHaveLength(0)
  resolve[0]({ marker: 1, props: {}, sceneTree: { elements: {} } })
  await Promise.all([first, second])
  expect(writes.map((v) => JSON.parse(v).core.marker)).toEqual([1, 2])
  expect(ack).toEqual([1, 2])
})

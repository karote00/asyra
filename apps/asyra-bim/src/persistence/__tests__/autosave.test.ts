import { it, expect, vi } from 'vitest'
import type { Core } from '@asyra/core'
import { createDocumentStorage } from '../document-storage.js'
import type { MemberGeometry } from '../../render-layers/member-geometry'
import type { SharedPublication } from '@asyra/factory'

it('appends one ordered increment per committed edit without snapshotting or acknowledging a failed prefix', async () => {
  const core = { save: vi.fn() } as unknown as Core
  const written: number[] = []
  const append = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('quota'))
  let revision = 1
  const storage = createDocumentStorage(
    core,
    {} as MemberGeometry,
    {
      getItem: () => null,

      setItem: vi.fn(),
      append,
      read: vi.fn()
    },
    () => true,
    () => revision,
    (r) => written.push(r),
    () => undefined
  )
  const edit = { publicationId: 'edit' } as SharedPublication
  const first = storage.append(edit)

  revision++
  const failure = storage.append({ ...edit, publicationId: 'undo' })

  revision++
  const later = storage.append({ ...edit, publicationId: 'redo' })

  await first
  await expect(failure).rejects.toThrow('quota')
  await expect(later).rejects.toThrow('quota')
  await expect(storage.reopen()).rejects.toThrow('quota')
  expect(core.save).not.toHaveBeenCalled()
  expect(written).toEqual([1])
  expect(append.mock.calls.map(([, value]) => value.publicationId)).toEqual([
    'edit',
    'undo'
  ])
})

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

      setItem: (_key, value) => {
        writes.push(value)
      }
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

it('does not acknowledge a failed durable write and permits the next save', async () => {
  const written: number[] = []
  const setItem = vi
    .fn()
    .mockRejectedValueOnce(new Error('aborted'))
    .mockResolvedValueOnce(undefined)
  const storage = createDocumentStorage(
    {
      save: async () => ({ props: {}, sceneTree: { elements: {} } })
    } as unknown as Core,
    {} as MemberGeometry,
    {
      getItem: () => null,

      setItem
    },
    () => true,
    () => 2,
    (revision) => written.push(revision),
    () => undefined
  )

  await expect(storage.save()).rejects.toThrow('aborted')
  expect(written).toEqual([])
  await storage.save()
  expect(written).toEqual([2])
})

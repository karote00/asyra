// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { setup, box, camera } from './fixtures/spatial-engine.js'
import type { SpatialDescriptor } from '../spatial-contract.js'

it('visits only indexed batch candidates and preserves unbatched, hidden and retired hit behavior', () => {
  const { engine, add, root } = setup(undefined, 1, true)

  try {
    const handles = Array.from({ length: 128 }, (_, i) =>
      add({ ...box, position: [i * 2, 0, 0] })
    )

    engine.execute({ type: 'flush' })
    const records = (
      engine as unknown as {
        objects: Map<object, { spatial?: SpatialDescriptor }>
      }
    ).objects
    let irrelevantReads = 0

    for (const handle of handles.slice(1)) {
      const record = records.get(handle)

      if (!record) {
        throw new Error('Missing retained record')
      }

      const spatial = record.spatial

      Object.defineProperty(record, 'spatial', {
        configurable: true,

        get: () => {
          irrelevantReads++

          return spatial
        }
      })
    }

    const pick = () =>
      engine.query({
        type: 'spatial-raycast',
        ray: { origin: [0, 0, 5], direction: [0, 0, -1] }
      })

    expect(pick()).toMatchObject({ hits: [{ object: handles[0] }] })
    expect(irrelevantReads).toBe(0)
    engine.execute({
      type: 'update-object',
      object: handles[0],
      properties: { 'spatialV0.opacity': 0.5 }
    })
    expect(pick()).toMatchObject({ hits: [{ object: handles[0] }] })
    engine.execute({
      type: 'update-object',
      object: handles[0],
      properties: { visible: false }
    })
    expect(pick()).toMatchObject({ hits: [] })
    engine.execute({
      type: 'update-object',
      object: handles[0],
      properties: { visible: true, 'spatialV0.opacity': 1 }
    })
    expect(pick()).toMatchObject({ hits: [{ object: handles[0] }] })
    engine.execute({ type: 'remove-child', parent: root, child: handles[0] })
    expect(pick()).toMatchObject({ hits: [] })
    engine.execute({ type: 'append-child', parent: root, child: handles[0] })
    expect(pick()).toMatchObject({ hits: [{ object: handles[0] }] })
    engine.execute({ type: 'destroy-object', object: handles[0] })
    expect(pick()).toMatchObject({ hits: [] })
  } finally {
    engine.destroy()
  }
})

it('keeps screen hit candidates independent of the spatial document size', () => {
  const { engine, add, root } = setup(undefined, 1, true)

  try {
    add(camera)
    for (let i = 0; i < 128; i++) {
      add({ ...box, position: [i * 2, 0, 0] })
    }

    const overlay = engine.execute({
      type: 'create-object',
      objectType: 'graphics',
      requestId: 'overlay',
      properties: {}
    }).object

    if (!overlay) {
      throw new Error('Missing overlay')
    }

    engine.execute({ type: 'append-child', parent: root, child: overlay })
    engine.execute({
      type: 'draw',
      object: overlay,
      operations: [
        { type: 'rect', x: 0, y: 0, width: 20, height: 20 },
        { type: 'fill', paint: { color: 0xffffff, alpha: 1 } }
      ]
    })
    engine.execute({ type: 'flush' })
    const records = (engine as unknown as { objects: Map<object, unknown> })
      .objects
    const reads = vi.spyOn(records, 'values')

    const hit = () =>
      engine.query({ type: 'hit-test', point: { x: 10, y: 10 } })

    expect(hit()).toMatchObject({ target: overlay })
    expect(reads).not.toHaveBeenCalled()
    reads.mockRestore()
    engine.execute({
      type: 'draw',
      object: overlay,
      operations: [{ type: 'clear' }]
    })
    expect(hit()).toMatchObject({ target: null })
    engine.execute({ type: 'destroy-object', object: overlay })
    expect(hit()).toMatchObject({ target: null })
  } finally {
    engine.destroy()
  }
})

it('does not enumerate ordinary meshes when no instance-detail consumer exists', () => {
  const { engine, add } = setup(undefined, 1, true)

  try {
    add(camera)
    for (let i = 0; i < 128; i++) {
      add({ ...box, position: [i * 2, 0, 0] })
    }

    engine.execute({ type: 'flush' })
    const records = (engine as unknown as { objects: Map<object, unknown> })
      .objects
    const reads = vi.spyOn(records, 'values')

    engine.execute({ type: 'flush' })
    expect(reads).not.toHaveBeenCalled()
    reads.mockRestore()
  } finally {
    engine.destroy()
  }
})

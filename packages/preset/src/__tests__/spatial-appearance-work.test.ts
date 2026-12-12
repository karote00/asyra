// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { setup, box } from './fixtures/spatial-engine.js'
import type { SpatialDescriptor } from '../spatial-contract.js'

it('applies appearance detail in its retained owner without reading pose or geometry', () => {
  const { engine, add } = setup()

  try {
    const object = add(box)

    engine.execute({ type: 'flush' })
    const records = (
      engine as unknown as {
        objects: Map<object, { spatial: SpatialDescriptor }>
      }
    ).objects
    const record = records.get(object)

    if (!record || record.spatial.kind !== 'mesh') {
      throw new Error('Missing mesh')
    }

    const descriptor = record.spatial
    const position = descriptor.position
    const shape = descriptor.shape
    const poseRead = vi.fn(() => position)
    const geometryRead = vi.fn(() => shape)

    Object.defineProperty(descriptor, 'position', {
      configurable: true,
      get: poseRead
    })
    Object.defineProperty(descriptor, 'shape', {
      configurable: true,
      get: geometryRead
    })
    engine.execute({
      type: 'update-object',
      object,
      properties: { 'spatialV0.color': 0xff3300 }
    })
    expect(record.spatial).toBe(descriptor)
    expect(poseRead).not.toHaveBeenCalled()
    expect(geometryRead).not.toHaveBeenCalled()
    expect(descriptor.color).toBe(0xff3300)
    expect(() =>
      engine.execute({
        type: 'update-object',
        object,
        properties: { 'spatialV0.color': 0x123456, 'spatialV0.opacity': 2 }
      })
    ).toThrow()
    expect(descriptor.color).toBe(0xff3300)
    engine.execute({
      type: 'update-object',
      object,
      properties: { 'spatialV0.selectable': false, 'spatialV0.roughness': 0.2 }
    })
    expect(descriptor.selectable).toBe(false)
    expect(descriptor.roughness).toBe(0.2)
    engine.execute({
      type: 'update-object',
      object,
      properties: { 'spatialV0.roughness': undefined }
    })
    expect(descriptor.roughness).toBe(0.65)
  } finally {
    engine.destroy()
  }
})

// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { SlotCoordinates } from '../spatial/slot-coordinates.js'
import { setup, box, camera } from './fixtures/spatial-engine.js'

it('preserves pending coordinates across reordering and axis changes until a native read', () => {
  const { engine, add } = setup(undefined, 1, true)

  try {
    add(camera)
    const left = add(box),
      right = add({ ...box, position: [4, 0, 0] })

    engine.execute({ type: 'flush' })
    const take = vi.spyOn(SlotCoordinates.prototype, 'take')

    const pair = (x: number, key: string, value: number) => ({
      changes: [
        { key: 'x', after: x },
        { key, after: value }
      ]
    })

    expect(
      engine.updateMeshCoordinates(
        [left, right],
        [pair(1, 'y', 2), pair(3, 'y', 4)]
      )
    ).toBe(true)
    const precise = 9.000000000001

    expect(
      engine.updateMeshCoordinates(
        [right, left],
        [pair(5, 'z', 6), pair(precise, 'z', 8)]
      )
    ).toBe(true)
    expect(take).not.toHaveBeenCalled()

    const bounds = (object: typeof left) =>
      engine.query({ type: 'spatial-bounds', object, space: 'world' })

    expect(bounds(left)).toMatchObject({
      bounds: { min: [precise - 0.5, 1.5, 7.5] }
    })
    engine.execute({
      type: 'update-object',
      object: right,
      properties: { 'spatialV0.x': 12 }
    })
    expect(bounds(right)).toMatchObject({
      bounds: { min: [11.5, 3.5, 5.5] }
    })
    expect(take).toHaveBeenCalled()
  } finally {
    vi.restoreAllMocks()
    engine.destroy()
  }
})

it('writes addressed instance coordinates without full matrix copies and keeps queries and edits exact', () => {
  const { engine, add, driver } = setup(undefined, 1, true)

  try {
    add(camera)
    const left = add(box),
      middle = add({ ...box, position: [-8, 0, 0] }),
      right = add({ ...box, position: [4, 0, 0] })
    const handles = [left, right]

    const bounds = (object: typeof left) =>
      engine.query({ type: 'spatial-bounds', object, space: 'world' })

    const row = (x: number, y: number) => ({
      changes: [
        { key: 'y', after: y },
        { key: 'x', after: x }
      ]
    })

    engine.execute({ type: 'flush' })
    const scene = vi.mocked(driver.render).mock.calls[0][0]
    const batch = scene.getObjectsByProperty(
      'isInstancedMesh',
      true
    )[0] as THREE.InstancedMesh
    const writes = vi.spyOn(batch, 'setMatrixAt')

    const submit = (x: number) =>
      engine.updateMeshCoordinates(handles, [row(2, 1), row(x, -3)])

    expect(submit(9)).toBe(true)
    engine.execute({ type: 'flush' })
    const p = 9.000000000001

    expect(submit(p)).toBe(true)
    expect(writes).not.toHaveBeenCalled()
    expect(() => submit(NaN)).toThrow()

    const ray = (x: number, y: number) =>
      engine.query({
        type: 'spatial-raycast',
        ray: { origin: [x, y, 8], direction: [0, 0, -1] }
      })

    expect(ray(0, 0)).toMatchObject({ hits: [] })
    expect(ray(p, -3)).toMatchObject({ hits: [{ object: right }] })
    expect(bounds(middle)).toMatchObject({
      bounds: { min: [-8.5, -0.5, -0.5] }
    })
    expect(bounds(right)).toMatchObject({
      bounds: { min: [p - 0.5, -3.5, -0.5] }
    })
    expect(batch.boundingBox?.max.x).toBe(p + 0.5)
    engine.execute({
      type: 'update-object',
      object: left,
      properties: { 'spatialV0.z': 7 }
    })
    expect(bounds(left)).toMatchObject({ bounds: { min: [1.5, 0.5, 6.5] } })
    const state = engine as unknown as {
      objects: Map<object, { properties: Record<string, unknown> }>
    }

    expect(
      Object.hasOwn(state.objects.get(right)?.properties ?? {}, 'spatialV0.z')
    ).toBe(false)
    handles.reverse()
    expect(submit(15)).toBe(true)
    expect(bounds(left)).toMatchObject({ bounds: { min: [14.5, -3.5, 6.5] } })
    engine.execute({
      type: 'update-object',
      object: left,
      properties: { visible: false }
    })
    engine.execute({ type: 'flush' })
    expect(submit(17)).toBe(true)
    expect(ray(17, -3)).toMatchObject({ hits: [] })
    engine.execute({
      type: 'update-object',
      object: left,
      properties: { visible: true }
    })
    expect(ray(17, -3)).toMatchObject({ hits: [{ object: left }] })
  } finally {
    vi.restoreAllMocks()
    engine.destroy()
  }
})

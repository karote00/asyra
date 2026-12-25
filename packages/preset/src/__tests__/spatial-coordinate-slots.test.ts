// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { RenderMesh, RenderGraphics } from '@asyra/render'
import {
  presentSpatialMesh,
  updateSpatialCoordinateRows
} from '../spatial/components.js'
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
    for (const fields of [
      [['z', 3]],
      [
        ['x', 4],
        ['y', 2],
        ['z', 4]
      ]
    ] as const) {
      const row = { changes: fields.map(([key, after]) => ({ key, after })) }

      expect(engine.updateMeshCoordinates([left], [row])).toBe(true)
      expect(take).not.toHaveBeenCalled()
    }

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

it('consumes a uniform spatial sample without expanding other rows and rejects an invalid tail before writing', () => {
  const { engine, add } = setup(undefined, 1, true)

  try {
    add(camera)
    const handles = [add(box), add({ ...box, position: [4, 0, 0] })]

    engine.execute({ type: 'flush' })
    const read = vi.fn(() => [{ key: 'z', after: 23 }])
    const rows = [
      { changes: [{ key: 'z', after: 17 }] },
      {
        get changes() {
          return read()
        }
      }
    ]

    const apply = (value: number) =>
      engine.updateMeshCoordinates(handles, rows, [Float64Array.of(17, value)])

    expect(apply(23)).toBe(true)
    expect(read).not.toHaveBeenCalled()
    expect(() =>
      engine.updateMeshCoordinates(handles, rows, [Float64Array.of(19, NaN)])
    ).toThrow()
    expect(
      engine.query({
        type: 'spatial-bounds',
        object: handles[0],
        space: 'world'
      })
    ).toMatchObject({ bounds: { min: [-0.5, -0.5, 16.5] } })
    expect(
      engine.query({
        type: 'spatial-bounds',
        object: handles[1],
        space: 'world'
      })
    ).toMatchObject({ bounds: { min: [3.5, -0.5, 22.5] } })
  } finally {
    engine.destroy()
  }
})

it('reuses a frozen graphics sequence and verifies mutable reordering', () => {
  if (box.kind !== 'mesh') {
    throw new Error('Expected a mesh fixture')
  }

  const left = new RenderGraphics(),
    right = new RenderGraphics()
  const descriptor = box
  const graphics = [left, right]
  const calls = vi.spyOn(RenderMesh, 'updateCoordinates').mockReturnValue(true)
  let reads = 0
  const sequence = new Proxy(Object.freeze(graphics.slice()), {
    get(target, key, receiver) {
      if (key === '0' || key === '1') {
        reads++
      }

      return Reflect.get(target, key, receiver)
    }
  })
  const sample = { keys: ['z'], after: [Float64Array.of(2, 4)], order: {} }
  const rows = [
    { changes: [{ key: 'z', after: 2 }] },
    { changes: [{ key: 'z', after: 4 }] }
  ]

  try {
    graphics.forEach((g, i) =>
      presentSpatialMesh(g, {
        id: 'part-' + i,
        descriptor,
        visible: true,
        scalarCoordinates: true
      })
    )

    const send = (list: readonly RenderGraphics[]) =>
      updateSpatialCoordinateRows(list, rows, sample)

    expect(send(sequence)).toBe(true)
    reads = 0
    expect(send(sequence)).toBe(true)
    expect(reads).toBe(0)
    expect(calls.mock.calls[1][0]).toBe(calls.mock.calls[0][0])
    expect(send(graphics)).toBe(true)
    graphics.reverse()
    expect(send(graphics)).toBe(true)
    expect(calls.mock.calls[3][0][0]).toBe(calls.mock.calls[2][0][1])
    const previous = calls.mock.calls[3][0]
    const inverse = { ...sample, order: {}, inverseOrder: sample.order }
    const lookup = WeakMap.prototype.get
    let resolutions = 0

    try {
      WeakMap.prototype.get = function (key) {
        if (key === left || key === right) {
          resolutions++
        }

        return lookup.call(this, key)
      }

      updateSpatialCoordinateRows(Object.freeze([left, right]), rows, inverse)
    } finally {
      WeakMap.prototype.get = lookup
    }

    expect(calls.mock.calls[4][0]).toEqual([previous[1], previous[0]])
    expect(resolutions).toBe(0)
  } finally {
    calls.mockRestore()
    left.destroy()
    right.destroy()
  }
})

it('shares a live slot layout across both traversal orders and retires it on native writes', () => {
  const { engine, add } = setup(undefined, 1, true)
  const bind = vi.spyOn(SlotCoordinates.prototype, 'bind')

  try {
    add(camera)
    const a = add(box),
      b = add({ ...box, position: [2, 0, 0] }),
      c = add({ ...box, position: [4, 0, 0] })

    engine.execute({ type: 'flush' })
    const direct = Object.freeze([a, b, c])
    const reverse = Object.freeze([c, b, a])

    const send = (handles: typeof direct, values: number[]) =>
      engine.updateMeshCoordinates(
        handles,
        values.map((after) => ({ changes: [{ key: 'x', after }] })),
        [Float64Array.from(values)]
      )

    bind.mockClear()
    expect(send(direct, [11, 22, 33])).toBe(true)
    expect(bind).toHaveBeenCalledTimes(3)
    expect(send(reverse, [90, 80, 70])).toBe(true)
    expect(bind).toHaveBeenCalledTimes(3)
    for (const [i, object] of direct.entries()) {
      expect(
        engine.query({ type: 'spatial-bounds', object, space: 'world' })
      ).toMatchObject({ bounds: { min: [69.5 + 10 * i, -0.5, -0.5] } })
    }

    expect(send(direct, [14, 25, 36])).toBe(true)
    expect(bind).toHaveBeenCalledTimes(3)
    engine.execute({
      type: 'update-object',
      object: b,
      properties: { 'spatialV0.z': 9 }
    })
    engine.execute({ type: 'flush' })
    expect(send(reverse, [30, 20, 10])).toBe(true)
    expect(bind).toHaveBeenCalledTimes(6)
    expect(
      engine.query({ type: 'spatial-bounds', object: b, space: 'world' })
    ).toMatchObject({ bounds: { min: [19.5, -0.5, 8.5] } })
  } finally {
    bind.mockRestore()
    engine.destroy()
  }
})

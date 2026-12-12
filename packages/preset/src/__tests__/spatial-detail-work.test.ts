// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { RenderGraphics } from '@asyra/render'
import { presentSpatialMesh, updateSpatialMesh } from '../spatial/components.js'
import { setup, box, camera } from './fixtures/spatial-engine.js'
import {
  readSpatialDescriptor,
  type SpatialDescriptor
} from '../spatial-contract.js'

const fixtures: ReturnType<typeof setup>[] = []

const fixture = () => {
  const value = setup()

  fixtures.push(value)

  return value
}

afterEach(() => {
  vi.restoreAllMocks()
  fixtures.splice(0).forEach(({ engine }) => engine.destroy())
})

it('routes spatial details without building filtered fields or entry-pair arrays', () => {
  const graphic = new RenderGraphics()

  presentSpatialMesh(graphic, { id: 'member', descriptor: box, visible: true })
  const map = vi.spyOn(Array.prototype, 'map')
  const filter = vi.spyOn(Array.prototype, 'filter')
  const position = [128, 2, 3] as const
  let mappings = 0,
    filters = 0

  try {
    for (let i = 0; i < 128; i++) {
      updateSpatialMesh(graphic, { position })
    }

    mappings = map.mock.calls.length
    filters = filter.mock.calls.length
  } finally {
    map.mockRestore()
    filter.mockRestore()
  }

  try {
    expect({ mappings, filters }).toEqual({ mappings: 0, filters: 0 })
    expect(
      graphic.children[0].getEngineProperties()['spatialV0.position']
    ).toBe(position)
  } finally {
    graphic.destroy()
  }
})

it('preserves own non-enumerable spatial fields and ignores inherited or unknown input', () => {
  const graphic = new RenderGraphics()

  presentSpatialMesh(graphic, { id: 'member', descriptor: box, visible: true })
  const position = [4, 5, 6] as const
  const ignored = vi.fn(() => {
    throw new Error('Unrelated input must not be read')
  })
  const fields = Object.defineProperties(
    Object.create({ rotation: [1, 0, 0, 0] }),
    {
      position: { value: position },
      color: { value: 0x123456, enumerable: true },
      unknown: { get: ignored, enumerable: true },
      [Symbol('unknown')]: { get: ignored, enumerable: true }
    }
  )

  try {
    updateSpatialMesh(graphic, fields)
    const output = graphic.children[0].getEngineProperties()

    expect(output['spatialV0.position']).toBe(position)
    expect(output['spatialV0.color']).toBe(0x123456)
    expect(output['spatialV0.rotation']).toEqual(box.rotation)
    expect(ignored).not.toHaveBeenCalled()
  } finally {
    graphic.destroy()
  }
})

it('routes only supplied adapter fields without scanning the complete spatial schema', () => {
  const graphic = new RenderGraphics()

  presentSpatialMesh(graphic, { id: 'member', descriptor: box, visible: true })
  const checks: PropertyKey[] = []
  const position = [4, 5, 6] as const
  const changes = new Proxy(
    { position },
    {
      getOwnPropertyDescriptor(target, key) {
        checks.push(key)

        return Reflect.getOwnPropertyDescriptor(target, key)
      }
    }
  )

  try {
    updateSpatialMesh(graphic, changes)
    expect(checks.filter((key) => key !== 'position')).toEqual([])
    expect(
      graphic.children[0].getEngineProperties()['spatialV0.position']
    ).toBe(position)
  } finally {
    graphic.destroy()
  }
})

it('keeps custom descriptor admission active for pose changes and rejection', () => {
  const read = vi.fn((value: unknown) => {
    const descriptor = readSpatialDescriptor(value)

    if (descriptor.position[0] > 5) {
      throw new Error('Position outside the configured domain')
    }

    return descriptor
  })
  const fixture = setup(undefined, 1, false, undefined, undefined, read)

  fixtures.push(fixture)
  const { engine, add } = fixture
  const object = add(box)

  read.mockClear()
  engine.execute({
    type: 'update-object',
    object,
    properties: { 'spatialV0.position': [4, 0, 0] }
  })
  expect(read).toHaveBeenCalledTimes(1)
  expect(() =>
    engine.execute({
      type: 'update-object',
      object,
      properties: { 'spatialV0.position': [6, 0, 0] }
    })
  ).toThrow('Position outside')
  expect(
    engine.query({ type: 'spatial-bounds', object, space: 'world' })
  ).toMatchObject({ bounds: { min: [3.5, -0.5, -0.5] } })
})

it('validates and applies a position detail without copying pose, validating rotation or resetting material', () => {
  const { engine, add } = fixture()
  const object = add(box)

  engine.execute({ type: 'flush' })
  const freeze = vi.spyOn(Object, 'freeze')
  const clone = vi.spyOn(globalThis, 'structuredClone')
  const quaternionValidation = vi.spyOn(Math, 'hypot')
  const color = vi.spyOn(THREE.Color.prototype, 'setHex')
  const position = [3, 4, 5]
  const records = (
    engine as unknown as {
      objects: Map<unknown, { spatial: SpatialDescriptor }>
    }
  ).objects
  const descriptor = records.get(object)?.spatial

  engine.execute({
    type: 'update-object',
    object,
    properties: { 'spatialV0.position': position }
  })
  expect({
    freeze: freeze.mock.calls.length,
    clone: clone.mock.calls.length,
    rotation: quaternionValidation.mock.calls.length,
    material: color.mock.calls.length
  }).toEqual({ freeze: 0, clone: 0, rotation: 0, material: 0 })
  expect(records.get(object)?.spatial).toBe(descriptor)
  expect(records.get(object)?.spatial.position).toBe(position)
  expect(
    engine.query({ type: 'spatial-bounds', object, space: 'world' })
  ).toMatchObject({ bounds: { min: [2.5, 3.5, 4.5], max: [3.5, 4.5, 5.5] } })
})

it('admits native pose deltas without constructing temporary field and validation Sets', () => {
  const { engine, add } = fixture()
  const object = add(box)

  engine.execute({ type: 'flush' })
  const NativeSet = globalThis.Set
  const allocations = vi.spyOn(globalThis, 'Set')

  allocations.mockImplementation(function (values) {
    return new NativeSet(values)
  })

  try {
    for (let index = 1; index <= 128; index++) {
      engine.execute({
        type: 'update-object',
        object,
        properties: { 'spatialV0.position': [index, 2, 3] }
      })
    }

    expect(allocations.mock.calls.length).toBe(0)
  } finally {
    allocations.mockRestore()
  }

  expect(
    engine.query({ type: 'spatial-bounds', object, space: 'world' })
  ).toMatchObject({
    bounds: { min: [127.5, 1.5, 2.5], max: [128.5, 2.5, 3.5] }
  })
})

it('applies a color detail once without resetting other material values or transforms', () => {
  const { engine, add } = fixture()
  const object = add(box)

  engine.execute({ type: 'flush' })
  const color = vi.spyOn(THREE.Color.prototype, 'setHex')
  const matrix = vi.spyOn(THREE.Object3D.prototype, 'updateMatrix')
  const freeze = vi.spyOn(Object, 'freeze')

  engine.execute({
    type: 'update-object',
    object,
    properties: { 'spatialV0.color': 0xff3300 }
  })
  expect(color.mock.calls).toEqual([[0xff3300]])
  expect(matrix).not.toHaveBeenCalled()
  expect(freeze).not.toHaveBeenCalled()
  color.mockClear()
  engine.execute({
    type: 'update-object',
    object,
    properties: { 'spatialV0.color': 0xff3300 }
  })
  expect(color).not.toHaveBeenCalled()
})

it('owns pose state per native object even when both objects receive the same descriptor', () => {
  const { engine, add } = fixture()
  const first = add(box),
    second = add(box)

  engine.execute({
    type: 'update-object',
    object: first,
    properties: {
      'spatialV0.position': [10, 0, 0],
      'spatialV0.scale': [2, 3, 4]
    }
  })
  expect(box.position).toEqual([0, 0, 0])
  expect(
    engine.query({ type: 'spatial-bounds', object: second, space: 'world' })
  ).toMatchObject({ bounds: { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] } })
  expect(
    engine.query({ type: 'spatial-bounds', object: first, space: 'world' })
  ).toMatchObject({ bounds: { min: [9, -1.5, -2], max: [11, 1.5, 2] } })
  expect(() =>
    engine.execute({
      type: 'update-object',
      object: first,
      properties: {
        'spatialV0.position': [20, 0, 0],
        'spatialV0.scale': [2, 0, 4]
      }
    })
  ).toThrow()
  expect(
    engine.query({ type: 'spatial-bounds', object: first, space: 'world' })
  ).toMatchObject({ bounds: { min: [9, -1.5, -2], max: [11, 1.5, 2] } })
})

it('applies sparse engine properties to retained storage and rejects invalid mixed screen/spatial updates atomically', () => {
  const { engine, add } = fixture()
  const object = add(box)
  const records = (
    engine as unknown as {
      objects: Map<unknown, { properties: Record<string, unknown> }>
    }
  ).objects
  const properties = records.get(object)?.properties

  engine.execute({
    type: 'update-object',
    object,
    properties: { 'spatialV0.position': [3, 4, 5] }
  })
  expect(records.get(object)?.properties).toBe(properties)
  expect(() =>
    engine.execute({
      type: 'update-object',
      object,
      properties: { 'spatialV0.position': [8, 9, 10], scaleX: NaN }
    })
  ).toThrow()
  expect(properties?.['spatialV0.position']).toEqual([3, 4, 5])
  expect(
    engine.query({ type: 'spatial-bounds', object, space: 'world' })
  ).toMatchObject({ bounds: { min: [2.5, 3.5, 4.5] } })
})

it('checks the complete detail patch before changing native output', () => {
  const { engine, add } = fixture()
  const object = add(box)

  engine.execute({ type: 'flush' })
  const color = vi.spyOn(THREE.Color.prototype, 'setHex')

  expect(() =>
    engine.execute({
      type: 'update-object',
      object,
      properties: {
        'spatialV0.position': [3, 4, 5],
        'spatialV0.color': 0xff3300,
        'spatialV0.opacity': 2
      }
    })
  ).toThrow()
  expect(color).not.toHaveBeenCalled()
  expect(
    engine.query({ type: 'spatial-bounds', object, space: 'world' })
  ).toMatchObject({ bounds: { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] } })
})

it('queries many retained objects without enumerating the scene per bounds or conversion query', () => {
  const { engine, add } = fixture()

  add(camera)
  const objects = Array.from({ length: 256 }, (_, i) =>
    add({ ...box, position: [i * 2, 0, 0] })
  )

  engine.execute({ type: 'flush' })
  const traversal = vi.spyOn(
    (engine as unknown as { objects: Map<object, unknown> }).objects,
    'values'
  )

  for (const [i, object] of objects.entries()) {
    expect(
      engine.query({ type: 'spatial-bounds', object, space: 'world' })
    ).toMatchObject({
      bounds: { min: [i * 2 - 0.5, -0.5, -0.5], max: [i * 2 + 0.5, 0.5, 0.5] }
    })
    expect(
      engine.query({
        type: 'spatial-convert',
        object,
        point: [0, 0, 0],
        to: 'world'
      })
    ).toMatchObject({ point: [i * 2, 0, 0] })
  }

  expect(traversal).not.toHaveBeenCalled()
})

it('invalidates query attachment through ancestor removal, reattachment and destruction', () => {
  const { engine, root, add } = fixture()
  const group = engine.execute({
    type: 'create-object',
    objectType: 'container',
    requestId: 'group',
    properties: {}
  }).object

  if (!group) {
    throw new Error('Missing group')
  }

  const object = add(box)

  engine.execute({ type: 'append-child', parent: root, child: group })
  engine.execute({ type: 'append-child', parent: group, child: object })

  const query = () =>
    engine.query({ type: 'spatial-bounds', object, space: 'world' })

  expect(query()).toMatchObject({ bounds: { min: [-0.5, -0.5, -0.5] } })
  engine.execute({ type: 'remove-child', parent: root, child: group })
  expect(query).toThrow(/Detached/)
  engine.execute({ type: 'append-child', parent: root, child: group })
  expect(query()).toMatchObject({ bounds: { max: [0.5, 0.5, 0.5] } })
  engine.execute({ type: 'destroy-object', object: group })
  expect(query).toThrow(/Detached/)
  engine.execute({ type: 'append-child', parent: root, child: object })
  expect(query()).toMatchObject({ bounds: { max: [0.5, 0.5, 0.5] } })
  engine.execute({ type: 'destroy-object', object })
  expect(query).toThrow(/Foreign|destroyed/)
})

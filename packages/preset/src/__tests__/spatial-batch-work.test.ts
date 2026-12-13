// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { setup, box, camera } from './fixtures/spatial-engine.js'
import { MeshBatches } from '../spatial/mesh-batches.js'

const fixtures: ReturnType<typeof setup>[] = []

afterEach(() => {
  vi.restoreAllMocks()
  fixtures.splice(0).forEach(({ engine }) => engine.destroy())
})

const fixture = () => {
  const value = setup(undefined, 1, true)

  fixtures.push(value)
  value.add(camera)
  const objects = Array.from({ length: 128 }, (_, i) =>
    value.add({ ...box, position: [i * 2, 0, 0] })
  )

  value.engine.execute({ type: 'flush' })
  const scene = vi.mocked(value.driver.render).mock.calls[0][0]
  const batch = scene.getObjectsByProperty(
    'isInstancedMesh',
    true
  )[0] as THREE.InstancedMesh

  batch.instanceMatrix.onUploadCallback()

  return { ...value, objects, batch }
}

it('retains linear bounds across translations and invalidates rotation, scale and placement lifetime', () => {
  const scene = new THREE.Scene()
  const batches = new MeshBatches(scene)
  const handle = {}
  const source = new THREE.Mesh(
    new THREE.BoxGeometry(2, 4, 6),
    new THREE.MeshBasicMaterial()
  )
  const descriptor = {
    ...box,
    kind: 'mesh' as const,
    shape: { kind: 'box' as const, size: [2, 4, 6] as const }
  }
  const position = new THREE.Vector3(1e6, -2, 17)
  const rotation = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0.3, 0.8, 0.2).normalize(),
    0.6
  )
  const scale = new THREE.Vector3(-2, 3, 0.5)
  const matrix = new THREE.Matrix4().compose(position, rotation, scale)

  source.geometry.computeBoundingBox()
  const bounds = source.geometry.boundingBox

  if (!bounds) {
    throw new Error('Missing source bounds')
  }

  const expected = (value: THREE.Matrix4) => bounds.clone().applyMatrix4(value)

  const verify = () => {
    batches.flush()
    const mesh = scene.children[0] as THREE.InstancedMesh
    const oracle = expected(matrix)

    for (const side of ['min', 'max'] as const) {
      for (const axis of ['x', 'y', 'z'] as const) {
        expect(mesh.boundingBox?.[side][axis]).toBeCloseTo(
          oracle[side][axis],
          9
        )
      }
    }
  }

  try {
    batches.set(handle, descriptor, source, matrix, true)
    verify()
    const transform = vi.spyOn(THREE.Box3.prototype, 'applyMatrix4')

    for (let sample = 0; sample < 128; sample++) {
      position.set(sample % 2 ? 1e6 + 0.001 : -1e6, 7.125, -3)
      matrix.compose(position, rotation, scale)
      batches.updatePlacement(handle, matrix, true)
    }

    expect(transform).not.toHaveBeenCalled()
    verify()
    transform.mockClear()
    rotation.setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.9)
    scale.set(4, 2, 3)
    matrix.compose(position, rotation, scale)
    batches.updatePlacement(handle, matrix, true)
    expect(transform).toHaveBeenCalledTimes(1)
    verify()
    transform.mockClear()
    batches.updatePlacement(handle, matrix, false)
    batches.flush()
    expect(
      (scene.children[0] as THREE.InstancedMesh).boundingBox?.isEmpty()
    ).toBe(true)
    batches.updatePlacement(handle, matrix, true)
    expect(transform).not.toHaveBeenCalled()
    verify()
    transform.mockClear()
    batches.remove(handle)
    batches.set(handle, descriptor, source, matrix, true)
    expect(transform).toHaveBeenCalledTimes(1)
    verify()
  } finally {
    batches.dispose()
    source.geometry.dispose()
    source.material.dispose()
  }
})

it('uploads contiguous changed slots together while preserving the exact untouched gaps', () => {
  const { engine, objects, batch } = fixture()

  for (const i of [2, 0, 1, 18, 17]) {
    engine.execute({
      type: 'update-object',
      object: objects[i],
      properties: { 'spatialV0.position': [i * 2, 3, 0] }
    })
  }

  engine.execute({ type: 'flush' })
  expect(batch.instanceMatrix.updateRanges).toEqual([
    { start: 0, count: 48 },
    { start: 272, count: 32 }
  ])
  const matrix = new THREE.Matrix4()

  batch.getMatrixAt(3, matrix)
  expect(matrix.elements[13]).toBe(0)
  batch.getMatrixAt(18, matrix)
  expect(matrix.elements[13]).toBe(3)
  expect(
    engine.query({
      type: 'spatial-raycast',
      ray: { origin: [34, 3, 10], direction: [0, 0, -1] }
    })
  ).toMatchObject({ hits: [{ object: objects[17] }] })
})

it('reduces each affected bounds ancestor once per native synchronization', () => {
  const { engine, objects, batch } = fixture()
  const pending = (
    engine as unknown as { translationUpdates: Set<THREE.Object3D> }
  ).translationUpdates
  const compare = vi.spyOn(THREE.Matrix4.prototype, 'equals')
  const union = vi.spyOn(THREE.Box3.prototype, 'union')
  const transform = vi.spyOn(THREE.Box3.prototype, 'applyMatrix4')

  objects.forEach((object, i) =>
    engine.execute({
      type: 'update-object',
      object,
      properties: { 'spatialV0.position': [i * 2, 4, 0] }
    })
  )
  expect(
    pending.size,
    'detached slots need no second hierarchy traversal'
  ).toBe(0)
  engine.execute({ type: 'flush' })
  expect(
    transform,
    'Translation preserves the admitted linear bounds'
  ).not.toHaveBeenCalled()
  expect(compare).not.toHaveBeenCalled()
  expect(union.mock.calls.length).toBeLessThanOrEqual(127)
  expect(batch.boundingBox?.min.toArray()).toEqual([-0.5, 3.5, -0.5])
  expect(batch.boundingBox?.max.toArray()).toEqual([254.5, 4.5, 0.5])
  expect(batch.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 2048 }])
  union.mockClear()
  engine.execute({ type: 'flush' })
  expect(union).not.toHaveBeenCalled()
})

it('updates an admitted batch placement without reading unchanged shape or material fields', () => {
  const { engine, objects, batch } = fixture()
  const records = (
    engine as unknown as {
      objects: Map<object, { spatial: Record<string, unknown> }>
    }
  ).objects
  const descriptor = records.get(objects[17])?.spatial

  if (!descriptor) {
    throw new Error('Missing admitted descriptor')
  }

  const reads = vi.fn()

  for (const field of ['shape', 'color', 'opacity', 'roughness']) {
    const value = descriptor[field]

    Object.defineProperty(descriptor, field, {
      configurable: true,
      enumerable: true,

      get() {
        reads(field)

        return value
      }
    })
  }

  engine.execute({
    type: 'update-object',
    object: objects[17],
    properties: { 'spatialV0.position': [34, 3, 0] }
  })
  engine.execute({ type: 'flush' })
  expect(reads).not.toHaveBeenCalled()
  expect(batch.instanceMatrix.updateRanges).toEqual([{ start: 272, count: 16 }])
  const matrix = new THREE.Matrix4()

  batch.getMatrixAt(17, matrix)
  expect(matrix.elements[13]).toBe(3)
  expect(
    engine.query({
      type: 'spatial-raycast',
      ray: { origin: [34, 3, 10], direction: [0, 0, -1] }
    })
  ).toMatchObject({ hits: [{ object: objects[17] }] })
})

it.each([true, false])(
  'preserves queued appearance changes around a pose update (%s)',
  (poseFirst) => {
    const { engine, objects, driver } = fixture()
    const pose = { 'spatialV0.position': [34, 3, 0] }
    const appearance = { 'spatialV0.color': 0xff3300 }

    for (const properties of poseFirst
      ? [pose, appearance]
      : [appearance, pose]) {
      engine.execute({ type: 'update-object', object: objects[17], properties })
    }

    engine.execute({ type: 'flush' })
    const scene = vi.mocked(driver.render).mock.calls[0][0]
    const batch = scene
      .getObjectsByProperty('isInstancedMesh', true)
      .find(
        (object) =>
          (
            (object as THREE.InstancedMesh)
              .material as THREE.MeshPhysicalMaterial
          ).color.getHex() === 0xff3300
      ) as THREE.InstancedMesh

    expect(batch).toBeDefined()
    const matrix = new THREE.Matrix4()

    batch.getMatrixAt(0, matrix)
    expect(matrix.elements[13]).toBe(3)
    expect(batch.count).toBe(1)
  }
)

it('retains native linear matrices for position changes and recomposes only changed rotation or scale', () => {
  const { engine, objects, batch } = fixture()
  const records = (
    engine as unknown as {
      objects: Map<object, { visual: THREE.Object3D }>
    }
  ).objects
  const worldMatrices = new Set<THREE.Matrix4>()

  for (const object of objects) {
    records
      .get(object)
      ?.visual.traverse((node) => worldMatrices.add(node.matrixWorld))
  }

  const traces: string[] = []
  const originalCompose = THREE.Matrix4.prototype.compose
  const compose = vi
    .spyOn(THREE.Matrix4.prototype, 'compose')
    .mockImplementation(function (
      this: THREE.Matrix4,
      ...args: Parameters<typeof originalCompose>
    ) {
      traces.push(
        new Error().stack
          ?.split('\n')
          .filter((line) => !line.includes('tinyspy'))
          .slice(1, 8)
          .join('\n') ?? ''
      )

      return originalCompose.apply(this, args)
    })
  const multiply = vi.spyOn(THREE.Matrix4.prototype, 'multiplyMatrices')

  objects.forEach((object, index) =>
    engine.execute({
      type: 'update-object',
      object,
      properties: { 'spatialV0.position': [index * 2, 3, 4] }
    })
  )
  engine.execute({ type: 'flush' })
  expect(compose).not.toHaveBeenCalled()
  expect(
    multiply.mock.contexts.filter((matrix) => worldMatrices.has(matrix)).length
  ).toBe(0)
  const matrix = new THREE.Matrix4()

  batch.getMatrixAt(17, matrix)
  expect(matrix.elements.slice(12, 15)).toEqual([34, 3, 4])
  expect(
    engine.query({
      type: 'spatial-raycast',
      ray: { origin: [34, 3, 10], direction: [0, 0, -1] }
    })
  ).toMatchObject({ hits: [{ object: objects[17] }] })
  compose.mockClear()
  traces.length = 0
  engine.execute({
    type: 'update-object',
    object: objects[17],
    properties: {
      'spatialV0.rotation': [0, 0, Math.SQRT1_2, Math.SQRT1_2],
      'spatialV0.scale': [2, 3, 4]
    }
  })
  engine.execute({ type: 'flush' })
  const placementMatrix = records.get(objects[17])?.visual.matrix

  expect(
    compose.mock.contexts.filter((matrix) => matrix === placementMatrix),
    traces.join('\n')
  ).toHaveLength(1)
  compose.mockClear()
  traces.length = 0
  engine.execute({
    type: 'update-object',
    object: objects[17],
    properties: {
      'spatialV0.position': [-5, 2, 7],
      'spatialV0.rotation': [0, 0, Math.SQRT1_2, Math.SQRT1_2],
      'spatialV0.scale': [2, 3, 4]
    }
  })
  engine.execute({ type: 'flush' })
  expect(compose).not.toHaveBeenCalled()
  batch.getMatrixAt(17, matrix)
  const expected = new THREE.Matrix4().compose(
    new THREE.Vector3(-5, 2, 7),
    new THREE.Quaternion(0, 0, Math.SQRT1_2, Math.SQRT1_2),
    new THREE.Vector3(2, 3, 4)
  )

  matrix.elements.forEach((value, index) =>
    expect(value).toBeCloseTo(expected.elements[index], 6)
  )
})

it('rejects a translation with a missing axis before changing the slot', () => {
  const { engine, objects, batch } = fixture()
  const position = [7, 8, 9]

  Reflect.deleteProperty(position, '1')
  expect(() =>
    engine.execute({
      type: 'update-object',
      object: objects[1],
      properties: { 'spatialV0.position': position }
    })
  ).toThrow(/position/)
  engine.execute({ type: 'flush' })
  expect(batch.instanceMatrix.updateRanges).toEqual([])
})

it('applies every coordinate group through Three methods with one upload range per contiguous run', () => {
  const { engine, objects, batch } = fixture()
  const visuals = (
    engine as unknown as { objects: Map<object, { visual: THREE.Object3D }> }
  ).objects
  const target = visuals.get(objects[7])?.visual.position

  if (!target) {
    throw new Error('Missing native position')
  }

  const set = vi.spyOn(target, 'set')
  const write = vi.spyOn(batch, 'setMatrixAt')
  const range = vi.spyOn(batch.instanceMatrix, 'addUpdateRange')
  const version = batch.instanceMatrix.version

  for (const i of [8, 7, 6, 12, 13]) {
    engine.execute({
      type: 'update-object',
      object: objects[i],
      properties: {
        'spatialV0.x': i + 0.25,
        'spatialV0.z': 6,
        'spatialV0.y': 4
      }
    })
  }

  engine.execute({ type: 'flush' })
  expect(write).toHaveBeenCalledTimes(5)
  expect(range.mock.calls).toEqual([
    [96, 48],
    [192, 32]
  ])
  expect(set.mock.calls).toEqual([[7.25, 4, 6]])
  expect(batch.instanceMatrix.version).toBe(version + 1)
  const matrix = new THREE.Matrix4()

  batch.getMatrixAt(7, matrix)
  expect(new THREE.Vector3().setFromMatrixPosition(matrix)).toEqual(target)
  batch.instanceMatrix.onUploadCallback()
  engine.execute({ type: 'flush' })
  expect(write).toHaveBeenCalledTimes(5)
  expect(batch.instanceMatrix.updateRanges).toHaveLength(0)
})

it('reuses the admitted slot tree height and sorted slot runs for ordered translation', () => {
  const { engine, objects, batch } = fixture()
  const height = vi.spyOn(Math, 'log2')
  const { groups } = (
    engine as unknown as {
      batches: {
        groups: Map<
          string,
          { mesh: THREE.InstancedMesh; pendingSlots: number[] }
        >
      }
    }
  ).batches
  const group = [...groups.values()].find((entry) => entry.mesh === batch)

  if (!group) {
    throw new Error('Missing instance group')
  }

  const sort = vi.spyOn(group.pendingSlots, 'sort')
  let sortedSlots = 0
  let heights = 0

  try {
    for (const [index, object] of objects.entries()) {
      engine.execute({
        type: 'update-object',
        object,
        properties: { 'spatialV0.position': [index * 2, 8, 0] }
      })
    }

    engine.execute({ type: 'flush' })
    heights = height.mock.calls.length
    sortedSlots = sort.mock.calls.length
  } finally {
    sort.mockRestore()
    height.mockRestore()
  }

  expect(batch.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 2048 }])
  expect(batch.boundingBox?.min.y).toBe(7.5)
  expect(heights).toBe(0)
  expect(sortedSlots).toBe(0)
})

it('accepts an ordered coordinate batch in one engine call and rejects invalid tails before any write', () => {
  const { engine, objects, batch } = fixture()
  const rows = objects.map((_, index) => ({
    changes: [
      { key: 'x', after: index * 2 + 1 },
      { key: 'y', after: 8 },
      { key: 'z', after: 0 }
    ]
  }))
  const matrix = new THREE.Matrix4()
  const execute = vi.spyOn(engine, 'execute')

  const readX = (index: number) => {
    batch.getMatrixAt(index, matrix)

    return matrix.elements[12]
  }

  rows[127].changes[1].after = NaN
  expect(() => engine.updateMeshCoordinates(objects, rows)).toThrow(
    /coordinate/i
  )
  engine.execute({ type: 'flush' })
  expect(readX(0)).toBe(0)
  rows[127].changes[1].after = 8
  execute.mockClear()
  expect(engine.updateMeshCoordinates(objects, rows)).toBe(true)
  expect(execute).not.toHaveBeenCalled()
  engine.execute({ type: 'flush' })
  objects.forEach((_, i) => expect(readX(i)).toBe(i * 2 + 1))
  expect(batch.boundingBox?.min.y).toBe(7.5)
  expect(batch.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 2048 }])
})

it('moves only the supplied axes for a planar batch and declines repeated or inconsistent keys without a prefix', () => {
  const { engine, objects, batch } = fixture()
  const rows = objects.map((_, i) => ({
    changes: [
      { key: 'z', after: i + 3 },
      { key: 'y', after: 2 }
    ]
  }))

  const verify = (expected: number[]) => {
    engine.execute({ type: 'flush' })
    const matrix = new THREE.Matrix4()

    batch.getMatrixAt(3, matrix)
    expect(new THREE.Vector3().setFromMatrixPosition(matrix).toArray()).toEqual(
      expected
    )
  }

  rows[127].changes[1].key = 'x'
  expect(engine.updateMeshCoordinates(objects, rows)).toBe(false)
  verify([6, 0, 0])
  rows[127].changes[1].key = 'y'
  const duplicate = rows.map(({ changes }) => ({
    changes: [changes[0], changes[0]]
  }))

  expect(engine.updateMeshCoordinates(objects, duplicate)).toBe(false)
  verify([6, 0, 0])
  expect(engine.updateMeshCoordinates(objects, rows)).toBe(true)
  verify([6, 2, 6])
})

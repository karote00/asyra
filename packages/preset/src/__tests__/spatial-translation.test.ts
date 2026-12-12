// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import * as THREE from 'three'
import { setup, box, camera } from './fixtures/spatial-engine.js'

const fixtures: ReturnType<typeof setup>[] = []

afterEach(() => {
  fixtures.splice(0).forEach(({ engine }) => engine.destroy())
})

it.each([
  { batched: true, translationFirst: true },
  { batched: true, translationFirst: false },
  { batched: false, translationFirst: true },
  { batched: false, translationFirst: false }
])(
  'preserves full pose invalidation, queries and retirement (%j)',
  ({ batched, translationFirst }) => {
    const fixture = setup(undefined, 1, batched)

    fixtures.push(fixture)
    const { engine, add } = fixture

    add(camera)
    const object = add(box)
    const native = engine as unknown as {
      objects: Map<object, { visual: THREE.Object3D; content: THREE.Mesh }>
      translationUpdates: Set<THREE.Object3D>
    }
    const record = native.objects.get(object)

    if (!record) {
      throw new Error('Missing native mesh')
    }

    engine.execute({ type: 'flush' })

    const update = (properties: Record<string, unknown>) =>
      engine.execute({ type: 'update-object', object, properties })

    const translation = { 'spatialV0.position': [7, 8, 9] }
    const linear = {
      'spatialV0.rotation': [0, 0, Math.SQRT1_2, Math.SQRT1_2],
      'spatialV0.scale': [2, 3, 4]
    }

    for (const fields of translationFirst
      ? [translation, linear]
      : [linear, translation]) {
      update(fields)
    }

    const rotation = new THREE.Quaternion(0, 0, Math.SQRT1_2, Math.SQRT1_2)
    const scale = new THREE.Vector3(2, 3, 4)

    const verify = (position: THREE.Vector3, flush = true) => {
      const expected = new THREE.Matrix4().compose(position, rotation, scale)
      const bounds = new THREE.Box3(
        new THREE.Vector3(-0.5, -0.5, -0.5),
        new THREE.Vector3(0.5, 0.5, 0.5)
      ).applyMatrix4(expected)

      if (flush) {
        engine.execute({ type: 'flush' })
      }

      // Ray queries must synchronize pending poses even before a rendered frame.
      expect(
        engine.query({
          type: 'spatial-raycast',
          ray: {
            origin: [position.x, position.y, position.z + 10],
            direction: [0, 0, -1]
          }
        })
      ).toMatchObject({ hits: [{ object }] })

      expect(record.visual.matrixWorld.elements).toEqual(expected.elements)
      expect(record.content.matrixWorld.elements).toEqual(expected.elements)
      const result = engine.query({
        type: 'spatial-bounds',
        object,
        space: 'world'
      })

      expect(result).toMatchObject({
        bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() }
      })
    }

    verify(new THREE.Vector3(7, 8, 9))
    for (let sample = 0; sample < 16; sample++) {
      const position = new THREE.Vector3(
        (sample % 2 ? 1e6 : -1e6) + 0.001,
        sample * 0.00001,
        sample * 0.125
      )

      update({ 'spatialV0.position': position.toArray() })
      verify(position, sample % 2 === 0)
    }

    update({ 'spatialV0.position': [3, 4, 5] })
    update({ 'spatialV0.shape': { kind: 'box', size: [4, 2, 1] } })
    engine.execute({ type: 'flush' })
    const expected = new THREE.Matrix4().compose(
      new THREE.Vector3(3, 4, 5),
      rotation,
      scale
    )

    expect(record.content.matrixWorld.elements).toEqual(expected.elements)
    update({ 'spatialV0.position': [10, 20, 30] })
    engine.execute({ type: 'destroy-object', object })
    expect(native.translationUpdates.size).toBe(0)
    engine.execute({ type: 'flush' })
  }
)

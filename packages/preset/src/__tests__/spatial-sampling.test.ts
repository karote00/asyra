import {
  Box3,
  BoxGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Vector3
} from 'three'
import { expect, it, vi } from 'vitest'
import { MeshBatches } from '../spatial/mesh-batches.js'
import { SamplingDirections, gridTilt } from '../spatial/sampling-directions.js'
import { box } from './fixtures/spatial-engine.js'

it('sends native sampling directions only on linear, visibility and slot lifetime changes', () => {
  const direction = vi.fn()
  const batches = new MeshBatches(new Scene(), () => ({
    object: new Group(),
    invalidate: vi.fn(),
    direction
  }))
  const source = new Mesh(new BoxGeometry(1, 100, 1), new MeshBasicMaterial())
  const member = {},
    matrix = new Matrix4()

  try {
    batches.set(member, box, source, matrix, true)
    expect(direction).toHaveBeenCalledTimes(1)
    for (let i = 1; i <= 128; i++) {
      batches.updatePlacement(member, matrix.setPosition(i, 0, 0), true, true)
    }

    batches.updatePlacement(member, matrix.setPosition(129, 0, 0), true)
    expect(direction).toHaveBeenCalledTimes(1)
    batches.updatePlacement(member, matrix.makeRotationZ(0.7), true)
    batches.updatePlacement(member, matrix.scale(new Vector3(1, 2, 1)), true)
    expect(direction).toHaveBeenCalledTimes(3)
    batches.updatePlacement(member, matrix, false)
    expect(direction).toHaveBeenLastCalledWith(0)
    batches.updatePlacement(member, matrix, true)
    expect(direction).toHaveBeenCalledTimes(5)
    batches.remove(member)
    expect(direction).toHaveBeenCalledTimes(6)
    expect(direction).toHaveBeenLastCalledWith(0)
  } finally {
    batches.dispose()
    source.geometry.dispose()
    source.material.dispose()
  }
})

it('avoids parallel rows for both tilt signs and releases hidden and removed directions', () => {
  const directions = new SamplingDirections()
  const first = directions.createTracker(),
    second = directions.createTracker()
  const bounds = new Box3(new Vector3(), new Vector3(1, 100, 1))
  const camera = new PerspectiveCamera()

  const choose = () => directions.angle(camera)

  expect(choose()).toBe(gridTilt)
  const left = new Matrix4().makeRotationZ(-gridTilt)

  first(0, bounds, left)
  second(0, bounds, left)
  expect(choose()).toBe(-gridTilt)
  first(0)
  expect(choose()).toBe(-gridTilt)
  first(0, bounds, new Matrix4().makeRotationZ(gridTilt))
  expect(Math.abs(choose())).toBeLessThan(gridTilt)
  second(0)
  expect(choose()).toBe(gridTilt)
  camera.rotateZ(2 * gridTilt)
  camera.updateMatrixWorld()
  expect(choose()).toBe(-gridTilt)
  camera.position.set(1, 3, 4)
  camera.updateMatrixWorld()
  expect(choose()).toBe(-gridTilt)
  first(0)
  expect(choose()).toBe(gridTilt)
  first(0, bounds, new Matrix4().makeScale(1, 0.01, 1))
  expect(choose()).toBe(gridTilt)
})

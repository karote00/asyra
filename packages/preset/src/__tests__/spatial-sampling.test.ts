// @vitest-environment node
import { refineRasterEdges } from '../spatial/raster-edges.js'
import {
  Box3,
  BoxGeometry,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Vector2,
  Vector3
} from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import { createSpatialSampling } from '../spatial/spatial-sampling.js'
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

it('clears the multisample attachments in the scene pass and restores the host on failure', () => {
  const camera = new PerspectiveCamera()
  const scene = new Scene()
  const projection = camera.projectionMatrix.clone()
  const inverse = camera.projectionMatrixInverse.clone()
  const passes: boolean[] = []
  const driver = {
    backend: { device: { limits: { maxTextureDimension2D: 8192 } } },
    coordinateSystem: camera.coordinateSystem,
    autoClear: false,
    clear: vi.fn(),
    setRenderTarget: vi.fn(),

    getDrawingBufferSize: (size: Vector2) => size.set(2400, 1594),

    render: vi.fn(() => {
      passes.push(driver.autoClear)
    })
  }
  const sampling = createSpatialSampling(
    driver as unknown as WebGPURenderer,
    new SamplingDirections()
  )

  try {
    sampling.draw(scene, camera)
    expect(driver.clear).not.toHaveBeenCalled()
    expect(passes).toEqual([true, false])
    expect(driver.setRenderTarget).toHaveBeenNthCalledWith(1, sampling.target)
    expect(driver.setRenderTarget).toHaveBeenLastCalledWith(null)
    driver.render.mockImplementationOnce(() => {
      throw new Error('scene pass failed')
    })
    expect(() => sampling.draw(scene, camera)).toThrow('scene pass failed')
    expect(driver.autoClear).toBe(false)
    expect(driver.setRenderTarget).toHaveBeenLastCalledWith(null)
    expect(camera.projectionMatrix.equals(projection)).toBe(true)
    expect(camera.projectionMatrixInverse.equals(inverse)).toBe(true)
    expect(driver.render).toHaveBeenCalledTimes(3)
  } finally {
    sampling.dispose()
  }
})

it('shortens correlated raster edges without changing the authored surface, bounds or attributes', () => {
  const ordinary = new BoxGeometry(1, 10, 1)
  const source = new BoxGeometry(0.002, 8, 0.002)
  const original = source.attributes.position.array.slice()
  const result = refineRasterEdges(source)

  try {
    expect(refineRasterEdges(ordinary)).toBe(ordinary)
    expect(result).not.toBe(source)
    expect(source.attributes.position.array).toEqual(original)
    expect(source.index).not.toBeNull()
    expect(result.index).toBeNull()
    expect(result.attributes.position.count / 3).toBeLessThanOrEqual(12 * 128)
    expect(result.attributes.normal.count).toBe(
      result.attributes.position.count
    )
    expect(result.attributes.uv.count).toBe(result.attributes.position.count)
    result.computeBoundingBox()
    expect(result.boundingBox).toEqual(source.boundingBox)
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3()
    const positions = result.attributes.position
    let area = 0

    for (let i = 0; i < positions.count; i += 3) {
      a.fromBufferAttribute(positions, i)
      b.fromBufferAttribute(positions, i + 1)
      c.fromBufferAttribute(positions, i + 2)
      expect(
        Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
      ).toBeLessThan(2)
      const normal = new Vector3().fromBufferAttribute(
        result.attributes.normal,
        i
      )
      const product = b.sub(a).cross(c.sub(a))

      expect(product.dot(normal)).toBeGreaterThan(0)
      area += product.length() / 2
    }

    expect(area).toBeCloseTo(4 * 8 * 0.002 + 2 * 0.002 ** 2, 7)
  } finally {
    ordinary.dispose()
    result.dispose()
    source.dispose()
  }
})

it('bounds additional raster triangles per mesh even on dense curved surfaces', () => {
  for (const sides of [32, 64, 512]) {
    const source = new CylinderGeometry(0.1, 0.1, 500, sides)
    const sourceCount =
      (source.index?.count ?? source.attributes.position.count) / 3
    const result = refineRasterEdges(source)

    try {
      const triangles =
        (result.index?.count ?? result.attributes.position.count) / 3

      expect(triangles).toBeGreaterThanOrEqual(sourceCount)
      expect(triangles - sourceCount).toBeLessThanOrEqual(1536)
      result.computeBoundingBox()
      expect(result.boundingBox).toEqual(source.boundingBox)
    } finally {
      if (result !== source) {
        result.dispose()
      }

      source.dispose()
    }
  }
})

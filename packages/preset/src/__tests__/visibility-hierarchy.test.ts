import { expect, it } from 'vitest'
import * as THREE from 'three'
import {
  buildVisibilityHierarchy,
  collectPixelCandidates
} from './fixtures/visibility-hierarchy.js'

it('retains every triangle and conservatively queries pixel footprints without rebuilding geometry', () => {
  const positions = new Float64Array([
    -1, -1, 0, 1, -1, 0, 0, 1, 0, 10, 10, 0, 11, 10, 0, 10, 11, 0
  ])
  const source = positions.slice()
  const hierarchy = buildVisibilityHierarchy([
    { positions, indices: [0, 1, 2, 3, 4, 5], color: [0, 0, 0] }
  ])

  expect(hierarchy.triangleCount).toBe(2)
  expect(hierarchy.nodeCount).toBe(3)
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100)

  camera.position.z = 3
  camera.updateMatrixWorld()
  const matrix = new THREE.Matrix4().multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse
  )

  expect(
    collectPixelCandidates(hierarchy, matrix.elements, 64, 64, 32, 32)
  ).toContain(0)
  expect(
    collectPixelCandidates(hierarchy, matrix.elements, 64, 64, 32, 32)
  ).not.toContain(1)
  const data = hierarchy.triangles,
    nodes = hierarchy.nodes

  for (let i = 0; i < 16; i++) {
    camera.position.x = i / 128
    camera.updateMatrixWorld()
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    expect(
      collectPixelCandidates(hierarchy, matrix.elements, 64, 64, 32, 32)
    ).toContain(0)
  }

  expect(hierarchy.triangles).toBe(data)
  expect(hierarchy.nodes).toBe(nodes)
  expect(positions).toEqual(source)
})

it('does not reject triangles crossing the eye or near plane when their bounds intersect the pixel cone', () => {
  const hierarchy = buildVisibilityHierarchy([
    {
      positions: new Float64Array([-1, -1, -1, 1, -1, -1, 0, 1, 1]),
      indices: [0, 1, 2],
      color: [1, 0, 0]
    }
  ])
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100)

  camera.updateMatrixWorld()
  expect(
    collectPixelCandidates(
      hierarchy,
      camera.projectionMatrix.elements,
      64,
      64,
      32,
      32
    )
  ).toEqual([0])
})

it('contains every independently clipped triangle with nonzero pixel area across rotated views', async () => {
  const { clipTriangle } = await import('./fixtures/general-mesh.js')
  const { convexHull, pixelCoverage } =
    await import('./fixtures/coverage-oracle.js')
  let seed = 17

  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0

    return seed / 0x100000000
  }

  const positions = Float32Array.from(
    { length: 36 * 9 },
    () => random() * 4 - 2
  )
  const indices = Array.from({ length: positions.length / 3 }, (_, i) => i)
  const hierarchy = buildVisibilityHierarchy([
    { positions, indices, color: [0, 0, 0] }
  ])
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 10)

  for (let view = 0; view < 4; view++) {
    camera.position.set(Math.sin(view) * 2, 0.2, Math.cos(view) * 2)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const matrix = new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    )
    const polygons = Array.from({ length: 36 }, (_, triangle) => {
      const vertices = [0, 1, 2].map(
        (corner) =>
          new THREE.Vector4(
            ...(Array.from(
              positions.slice(
                triangle * 9 + corner * 3,
                triangle * 9 + corner * 3 + 3
              )
            ) as [number, number, number]),
            1
          )
            .applyMatrix4(matrix)
            .toArray() as [number, number, number, number]
      )

      return convexHull(
        clipTriangle(vertices).map((v) => [
          (v[0] / v[3] + 1) * 8,
          (v[1] / v[3] + 1) * 8
        ])
      )
    })
    const queryOnly = { nodes: hierarchy.nodes }

    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const candidates = collectPixelCandidates(
          queryOnly,
          matrix.elements,
          16,
          16,
          x,
          y
        )

        polygons.forEach((polygon, id) => {
          if (pixelCoverage(polygon, x, y) > 1e-8) {
            expect(candidates, `${view}/${x}/${y}/${id}`).toContain(id)
          }
        })
      }
    }
  }
})

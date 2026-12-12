import { expect, it } from 'vitest'
import { Box3, Mesh, Vector3 } from 'three'
import {
  initialSession,
  inBasket,
  type Point
} from '../../domain/harvester-session'
import {
  basket,
  basketLanding,
  trayHeight,
  type BasketItem
} from '../../domain/harvest-basket'
import {
  complete,
  mountedGreenhouse,
  requireGeometry
} from './harvest-greenhouse'
import {
  createHarvestClearance,
  interpolateHarvestPose
} from '../harvester-clearance'
import { separateHarvestFruit } from '../harvester-field'

const planted = mountedGreenhouse()

function trayLayer(item: BasketItem) {
  return [-0.115, 0, 0.115].flatMap((x) =>
    [-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12].map((z) => ({
      ...item,
      center: [x, item.center[1], z] as Point
    }))
  )
}

it('Reserve the last supported landing in a nearly full basket without displacing fruit', async () => {
  const { site, station, rig } = await planted
  const start = initialSession(station.target)
  const rehearsal = complete(
    createHarvestClearance(site, station, rig).rehearse(start)
  )

  expect(rehearsal.blocked).toBeNull()
  const load = requireGeometry(
    requireGeometry(rehearsal.stages.at(-2)).path.at(-1)
  )
  const settled = requireGeometry(rehearsal.stages.at(-1)).path[0]
  const landing = requireGeometry(
    basketLanding(requireGeometry(load.target), load.fruit.position, [])
  )
  const layer = trayLayer(landing.item)
  const contents = layer.filter(
    ({ center: [x, , z] }) => x !== 0 || z !== -0.12
  )
  const previous = structuredClone(contents)

  expect(contents).toHaveLength(20)
  expect(
    basketLanding(requireGeometry(load.target), load.fruit.position, contents)
  ).toEqual(landing)
  expect(
    basketLanding(requireGeometry(load.target), load.fruit.position, layer)
  ).toBeUndefined()
  expect(settled.fruit.placed).toBe(true)
  expect(landing.item.center).toEqual(settled.fruit.position)
  expect(landing.item.center[1]).toBeLessThan(trayHeight + basket.wallHeight)
  expect(Math.abs(settled.fruit.roll)).toBeGreaterThan(1)
  const { moving } = separateHarvestFruit(site, station)
  const neighbours = contents.map(
    ({ center: [x, , z], halfWidth: w, halfDepth: d, top }) =>
      new Box3(
        new Vector3(x - w, trayHeight, z - d),
        new Vector3(x + w, top, z + d)
      )
  )
  const parts: { mesh: Mesh; indices: number[] }[] = []

  moving.traverse((mesh) => {
    if (mesh instanceof Mesh) {
      parts.push({
        mesh,
        indices: [...new Set<number>(mesh.geometry.index.array)]
      })
    }
  })
  expect(parts.length).toBeGreaterThan(0)
  let bottom = Infinity
  const vertex = new Vector3()

  for (let frame = 0; frame <= 80; frame++) {
    const pose = interpolateHarvestPose(load, settled, frame / 80)

    moving.position.set(...pose.fruit.position)
    moving.rotation.z = pose.fruit.roll
    moving.updateMatrixWorld(true)
    const box = new Box3()

    // The static plant and the cut fruit share vertex buffers. Only the
    // carried indices move with the hand.
    for (const { mesh, indices } of parts) {
      for (const index of indices) {
        box.expandByPoint(
          vertex
            .fromBufferAttribute(mesh.geometry.attributes.position, index)
            .applyMatrix4(mesh.matrixWorld)
        )
      }
    }

    bottom = box.min.y
    expect(bottom).toBeGreaterThanOrEqual(trayHeight - 1e-6)
    expect(Math.max(-box.min.x, box.max.x)).toBeLessThan(basket.halfWidth)
    expect(Math.max(-box.min.z, box.max.z)).toBeLessThan(basket.halfLength)
    expect(neighbours.some((n) => n.intersectsBox(box))).toBe(false)
  }

  expect(bottom - trayHeight).toBeLessThan(0.0003)
  expect(contents).toEqual(previous)
})

it('Reject rim escape and occupied rolling paths even when the release point is clear', async () => {
  const { station } = await planted
  const target = requireGeometry(station.target)
  const session = initialSession(target)
  const centre = trayHeight + 0.107

  expect(basketLanding(target, [Number.EPSILON, centre, 0], [])?.roll).toBe(
    basketLanding(target, [-Number.EPSILON, centre, 0], [])?.roll
  )
  const height = trayHeight + 0.107
  const release: Point = [
    0.02,
    height,
    basket.halfLength - target.radius - 0.00001
  ]

  expect(inBasket(session, release)).toBe(false)
  const landing = requireGeometry(basketLanding(target, [0.085, height, 0], []))
  const layer = trayLayer(landing.item)
  const neighbour = requireGeometry(
    layer.find((item) => item.center[0] === 0 && item.center[2] === 0)
  )

  expect(landing.release[0]).toBeGreaterThan(2 * neighbour.halfWidth)
  expect(landing.item.center[0]).toBeLessThan(2 * neighbour.halfWidth)
  expect(basketLanding(target, landing.release, [neighbour])).toBeUndefined()
  expect(
    basketLanding(target, [-0.085, height, 0], [neighbour])
  ).toBeUndefined()
  expect(basketLanding(target, [0.135, height, 0], [])).toBeUndefined()
  expect(basketLanding(target, [0, height, NaN], [])).toBeUndefined()
  for (let x = -0.16; x <= 0.16; x += 0.01) {
    for (let z = -0.17; z <= 0.17; z += 0.01) {
      expect(basketLanding(target, [x, height, z], layer)).toBeUndefined()
    }
  }
})

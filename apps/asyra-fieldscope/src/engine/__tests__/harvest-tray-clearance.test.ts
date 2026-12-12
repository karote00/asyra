import { Quaternion, Vector3 } from 'three'
import { expect, it } from 'vitest'
import {
  basket,
  trayHeight,
  type BasketItem
} from '../../domain/harvest-basket'
import type { Point } from '../../domain/harvester-session'
import { createHarvestClearance } from '../harvester-clearance'
import { corridors } from '../harvest-corridors'
import { proposeCycle } from '../harvest-cycle'
import { firstPath } from './harvest-corridors'
import { commissioned, requireGeometry } from './harvest-greenhouse'
import load from './loaded-tray.json'

// Outward-rounded unions of measured skin bounds over the loaded trial.
// Each row is [left, right, near, far, top] in millimetres from the liner.
function envelope([left, right, near, far, top]: number[]): BasketItem {
  return {
    center: [
      (left + right) / 2000,
      trayHeight + top / 2000,
      (near + far) / 2000
    ],
    halfWidth: (right - left) / 2000,
    halfDepth: (far - near) / 2000,
    top: trayHeight + top / 1000
  }
}

function position([x, y, z]: number[]): Point {
  return [x / 1000, trayHeight + y / 1000, z / 1000]
}

it('Sweep mounted transfer and withdrawal against the deeper rim and a dense measured load', async () => {
  const scene = await commissioned()
  const { site, rig } = scene
  const tray = requireGeometry(rig.machine.getObjectByName('receiving-basket'))
  const walls = tray.children.filter((part) => part.position.y > trayHeight)

  expect(walls).toHaveLength(4)
  for (const wall of walls) {
    wall.scale.y = load.wallMm / (1000 * basket.wallHeight)
    wall.position.y = trayHeight + load.wallMm / 2000
  }

  rig.machine.updateMatrixWorld(true)
  const items = load.preload.map(envelope)

  expect(items).toHaveLength(231)
  const peak = Math.max(...items.map((item) => item.top)) - trayHeight

  expect(peak).toBeGreaterThan(basket.wallHeight)
  expect(peak).toBeLessThan(load.wallMm / 1000)
  // Generate only joint proposals with the stationary planner. Use the
  // measured occupancy for every clearance decision, including withdrawal.
  const {
    start,
    station,
    guard,
    cycle,
    load: loaded,
    settled
  } = firstPath(scene)
  const checked = createHarvestClearance(site, station, rig, items)
  const centre = requireGeometry(
    proposeCycle(start, guard, corridors[0], [0, trayHeight + 0.107, 0], [])
  )
  const centreLoad = requireGeometry(centre.stages[4].path.at(-1))

  expect(checked.check(centreLoad, centre.stages[5].path[0])).toBe('basket')
  expect(checked.inspectPose(start, start, [0, 1, 2, 3])).toBeNull()
  let previous = start

  for (const stage of cycle.stages) {
    if (stage.stage === 'deposit') {
      break
    }

    for (const next of stage.path) {
      expect(checked.check(previous, next), stage.stage).toBeNull()
      previous = next
    }
  }

  expect(previous).toBe(loaded)
  const release = position(load.releaseMm)

  loaded.fruit.position.forEach((n, i) => expect(n).toBeCloseTo(release[i], 7))
  expect(checked.check(loaded, settled)).toBeNull()

  // The stationary solver only models a roll on the liner. The additional
  // measured envelope covers the full 3D orientation for the return sweep.
  const after = createHarvestClearance(site, station, rig, [
    ...items,
    envelope(load.afterDeposit)
  ])
  const placed = structuredClone(settled)

  placed.fruit.position = position(load.restCentreMm)
  const rotation = new Quaternion().fromArray(load.restOrientation).normalize()
  const axis = new Vector3(0, 1, 0).applyQuaternion(rotation)

  placed.fruit.roll = Math.acos(axis.y)
  const withdrawn = { ...cycle.end, fruit: placed.fruit }

  expect(after.check(placed, withdrawn)).toBeNull()
  expect(after.inspectPose(start, withdrawn, [0, 1, 2, 3])).toBeNull()
})

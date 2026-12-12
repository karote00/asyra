import { Box3, Mesh, Vector3 } from 'three'
import { expect, it } from 'vitest'
import {
  basket,
  initialLayer,
  landingOptions,
  trayHeight
} from '../../domain/harvest-basket'
import {
  gait,
  initialSession,
  stride,
  toolPoint
} from '../../domain/harvester-session'
import { corridors } from '../harvest-corridors'
import { createHarvestClearance } from '../harvester-clearance'
import { separateHarvestFruit } from '../harvester-field'
import { targetPose } from './harvest-geometry'
import { commissioned, requireGeometry } from './harvest-greenhouse'

const greenhouse = commissioned()

it('Distinguish exhausted single-layer routes from physical tray occupancy', async () => {
  const { site, station } = await greenhouse
  const target = requireGeometry(station.target)
  const preset = initialLayer('full', target)

  expect(preset).toHaveLength(21)
  expect(landingOptions(target, preset)).toHaveLength(0)

  // Only the indexed partition follows the gripper. The attribute buffer
  // also contains unrelated plant geometry.
  const { moving } = separateHarvestFruit(site, station)
  const bounds = new Box3()
  const vertex = new Vector3()

  moving.position.set(0, 0, 0)
  moving.rotation.z = preset[0].roll
  moving.updateMatrixWorld(true)
  moving.traverse((part) => {
    if (part instanceof Mesh) {
      for (const index of new Set<number>(part.geometry.index.array)) {
        bounds.expandByPoint(
          vertex
            .fromBufferAttribute(part.geometry.attributes.position, index)
            .applyMatrix4(part.matrixWorld)
        )
      }
    }
  })

  const size = bounds.getSize(new Vector3())
  const floor = 4 * basket.halfWidth * basket.halfLength

  expect(size.x).toBeGreaterThan(target.halfHeight * 2)
  expect(size.z).toBeGreaterThan(target.radius * 2)
  expect((preset.length * size.x * size.z) / floor).toBeLessThan(0.36)

  // A counterexample to a full floor. These are static placements only.
  const previous: Box3[] = []
  const tray = new Box3(
    new Vector3(-basket.halfWidth, trayHeight - 1e-7, -basket.halfLength),
    new Vector3(
      basket.halfWidth,
      trayHeight + basket.wallHeight,
      basket.halfLength
    )
  )

  function place(x: number, y: number, z: number) {
    const box = bounds.clone().translate(new Vector3(x, y, z))

    expect(box.min.y).toBeCloseTo(trayHeight, 6)
    expect(tray.containsBox(box)).toBe(true)
    expect(previous.some((other) => other.intersectsBox(box))).toBe(false)
    previous.push(box)
  }

  for (const { center, roll } of preset) {
    expect(roll).toBe(preset[0].roll)
    place(...center)
  }

  for (const {
    center: [x, y, z]
  } of preset) {
    if (x !== 0) {
      place(x / 2, y, z)
    }
  }

  expect(previous).toHaveLength(35)
})

it('Track both tools against the same rooted fruit and expose obstructed travel offsets', async () => {
  const { site, rig, sources } = await greenhouse
  const blocked = [0.04, -0.065, 0.065]
  const parts = ['Shoulder', 'Blade_pivot', 'Wrist_roll']

  for (const [i, source] of sources.entries()) {
    const guard = createHarvestClearance(site, source, rig)
    const { grip, blade } = corridors[i]

    const at = (distance: number) => {
      const pose = initialSession(source.target)

      pose.phase = distance / stride
      pose.legs = pose.legs.map((_, j) => gait(pose.phase, j))
      for (const [arm, { pitch, tilt, roll }] of [grip, blade].entries()) {
        const aim = requireGeometry(targetPose(pose, arm, pitch, tilt, roll))

        pose.arms[arm] = aim.arms[arm]
      }

      const held = guard.toolStroke(pose, 0, 100)
      const hit = guard.inspectPose(pose, held, [0, 1, 2, 3])

      return { held, hit }
    }

    // Sample three successive cut windows one third of a gait cycle apart.
    // Endpoint feasibility cannot certify the intervening swept paths.
    const offset = -0.145 + (i * stride) / 3

    for (const change of [-0.005, 0, 0.005]) {
      const { held, hit } = at(offset + change)

      expect(hit).toBeNull()
      expect(held.fruit.holder).toBe(0)
      const centre = toolPoint(held, 0, held.fruit.gripOffset)

      expect(
        new Vector3(...centre).distanceTo(new Vector3(...source.target.center))
      ).toBeLessThan(1e-6)
      expect(guard.toolStroke(held, 1, 16).fruit.cut).toBe(true)
    }

    const { hit } = at(blocked[i])

    expect(hit?.reason).toBe('tomatoes')
    expect(hit?.collision?.contact.part).toBe(parts[i])
    if (i === 1) {
      expect(hit?.collision?.contact.component).toBe('stems')
    }
  }
})

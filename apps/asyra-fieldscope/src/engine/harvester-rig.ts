import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  armBase,
  initialSession,
  fingerAngle,
  harvestToolScale,
  stride,
  type Point,
  type Session
} from '../domain/harvester-session'
import { assembleChassis } from './harvester-body'
import { loadArmAsset, makeGripper } from './arm-bench-view'

export type ReviewPart = 'chassis' | 'arm' | 'shears' | 'gripper' | 'leg'
const rad = Math.PI / 180

function group(parent: T.Object3D, p: Point = [0, 0, 0]) {
  const g = new T.Group()

  g.position.set(...p)
  parent.add(g)

  return g
}

export async function loadHarvesterRig(
  specimens?: Map<ReviewPart, T.Object3D>
) {
  const { scene: template } = await loadArmAsset()

  return assembleHarvester(template, specimens)
}

export function assembleHarvester(
  template: T.Group,
  specimens?: Map<ReviewPart, T.Object3D>
) {
  const machine = new T.Group()

  machine.name = 'harvester'
  const { legs, chassis } = assembleChassis(machine)

  chassis.name = 'chassis'
  legs.forEach((leg, i) => {
    leg.spread.name = 'leg-' + i
  })
  specimens?.set('chassis', chassis.clone(true))
  const armParts: ((s: Session) => void)[] = []

  for (let i = 0; i < 4; i++) {
    const base = group(machine, armBase(i))

    base.name = 'arm-' + i
    const turning = group(base),
      arm = i === 3 ? template : template.clone(true)

    turning.add(arm)

    const part = (n: string) => {
      const o = arm.getObjectByName(n)

      if (!o) {
        throw new Error(n)
      }

      return o
    }

    const shoulder = part('Shoulder'),
      elbow = part('Elbow'),
      forearm = part('Forearm'),
      wrist = part('Wrist_roll'),
      socket = part('Tool_socket'),
      shears = part('Detachable_shears'),
      blade = part('Blade_pivot')
    const grip = makeGripper()

    if (i === 0 && specimens) {
      const bare = arm.clone(true)

      bare.getObjectByName('Detachable_shears')?.removeFromParent()
      specimens.set('arm', bare)
      specimens.set('shears', shears.clone(true))
      const hand = grip.group.clone(true)

      hand.rotation.z = -Math.PI / 2
      specimens.set('gripper', hand)
      const leg = legs[2]

      leg.hip.rotation.x = -0.52
      leg.knee.rotation.x = 1.14
      leg.ankle.rotation.x = -0.62
      const limb = leg.spread.clone(true)

      limb.position.set(0, 0, 0)
      specimens.set('leg', limb)
    }

    grip.group.name = 'Gripper'
    grip.fingers.forEach((finger, n) => {
      finger.name = 'Finger-' + n
    })
    grip.group.scale.setScalar(harvestToolScale)
    shears.scale.setScalar(harvestToolScale)
    socket.add(grip.group)
    armParts.push((s) => {
      const a = s.arms[i]

      turning.rotation.y = a.yaw * rad
      shoulder.rotation.z = a.shoulder * rad
      elbow.rotation.z = a.elbow * rad
      forearm.rotation.z = a.forearm * rad
      wrist.rotation.order = 'ZYX'
      wrist.rotation.z = a.tilt * rad
      wrist.rotation.x = a.wrist * rad
      grip.group.visible = a.tool === 'gripper'
      shears.visible = a.tool === 'shears'
      blade.rotation.z = (-15 * rad * a.stroke) / 100
      for (const f of grip.fingers) {
        f.rotation.z = fingerAngle(a.stroke) * rad
      }
    })
  }

  machine.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.castShadow = true
    }
  })

  return {
    machine,

    update(s: Session) {
      machine.position.z = s.phase * stride
      legs.forEach((l, i) => {
        const a = s.legs[i]

        l.spread.rotation.z = a.spread * rad
        l.hip.rotation.x = a.hip * rad
        l.knee.rotation.x = a.knee * rad
        l.ankle.rotation.x = a.ankle * rad
      })
      armParts.forEach((set) => set(s))
    }
  }
}

/** Bake the parked transforms once. One draw per compatible material stream. */
export function batchParkedHarvester(machine: T.Group) {
  machine.updateMatrixWorld(true)
  const body = machine
    .getObjectByName('chassis')
    ?.getObjectByProperty('isMesh', true)
  const parked = new T.Group()

  parked.name = machine.name
  const groups = new Map<
    string,
    { material: T.Material; geometries: T.BufferGeometry[]; chassis: boolean }
  >()

  machine.traverseVisible((part) => {
    if (!(part instanceof T.Mesh)) {
      return
    }

    const geometry = part.geometry.clone().applyMatrix4(part.matrixWorld)

    if (Array.isArray(part.material)) {
      const mesh = new T.Mesh(geometry, part.material)

      mesh.castShadow = true
      mesh.name = part === body ? 'chassis' : part.name
      parked.add(mesh)

      return
    }

    const fields = Object.keys(geometry.attributes).sort().join(',')
    const key = [part.material.uuid, fields, Boolean(geometry.index)].join(':')
    let batch = groups.get(key)

    if (!batch) {
      batch = { material: part.material, geometries: [], chassis: false }
      groups.set(key, batch)
    }

    batch.geometries.push(geometry)
    batch.chassis ||= part === body
  })
  for (const batch of groups.values()) {
    const geometry = mergeGeometries(batch.geometries)

    if (!geometry) {
      throw new Error('Incompatible parked harvester geometry')
    }

    const mesh = new T.Mesh(geometry, batch.material)

    mesh.castShadow = true
    if (batch.chassis) {
      mesh.name = 'chassis'
    }

    parked.add(mesh)
  }

  return parked
}

export async function loadParkedHarvester() {
  const rig = await loadHarvesterRig()

  rig.update(initialSession(null))

  return batchParkedHarvester(rig.machine)
}

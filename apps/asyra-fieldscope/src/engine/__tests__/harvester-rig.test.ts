import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Mesh, PerspectiveCamera, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { DEFAULT_CONFIGURATION } from '../../domain/farm-configuration'
import { createStructure } from '../../domain/greenhouse'
import { initialSession } from '../../domain/harvester-session'
import { SiteGeometry } from '../../render-app/site-geometry'
import {
  INITIAL_VIEW,
  buildSiteMeshes,
  cameraPreset
} from '../../render-app/site-projection'
import { selectHarvestStation } from '../harvester-field'
import { assembleHarvester, batchParkedHarvester } from '../harvester-rig'
import { release } from '../arm-bench-view'

it('installs only the articulated assembly and frames all four tool sockets on greenhouse entry', async () => {
  const bytes = await readFile(
    new URL('../../../design/arm-study/arm.glb', import.meta.url)
  )
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(bytes).buffer,
    ''
  )
  const rig = assembleHarvester(scene)
  const config = DEFAULT_CONFIGURATION
  const geometry = new SiteGeometry()
  const site = geometry.prepareScene(config, buildSiteMeshes(config, geometry))
  const station = selectHarvestStation(site, config.width, INITIAL_VIEW)
  const pose = initialSession(station.target)

  rig.update(pose)
  rig.machine.position.set(...station.origin)
  rig.machine.updateMatrixWorld(true)
  if (!station.selected) {
    throw new Error('Missing harvest crop at the entrance')
  }

  expect(station.selected.model.species).toBe('tomato-yu-nu')
  const camera = cameraPreset(INITIAL_VIEW.camera, config, station)
  const view = new PerspectiveCamera(camera.fov, 1.25, camera.near, camera.far)

  view.position.set(...camera.position)
  view.lookAt(...camera.target)
  view.updateMatrixWorld(true)
  // The entrance frame includes the harvest crop and looks toward the near rows.
  expect(camera.position[2]).toBeGreaterThan(station.origin[2])
  const aislePosts = createStructure().filter(
    (member) =>
      member.kind === 'post' && member.points[0][0] === 2 * config.width
  )

  expect(
    aislePosts.some(({ points }) => {
      const z = points[0][2]

      return z > station.origin[2] && z < camera.position[2]
    })
  ).toBe(false)
  const fruit = new Vector3(...station.selected.position).project(view)

  expect(Math.abs(fruit.x)).toBeLessThan(1)
  expect(Math.abs(fruit.y)).toBeLessThan(1)
  expect(rig.machine.children.map((part) => part.name).sort()).toEqual(
    [
      'chassis',
      ...pose.arms.map((_, i) => 'arm-' + i),
      ...pose.legs.map((_, i) => 'leg-' + i)
    ].sort()
  )
  for (const [i, arm] of pose.arms.entries()) {
    const mount = rig.machine.getObjectByName('arm-' + i)
    const socket = mount?.getObjectByName('Tool_socket')

    if (!mount || !socket) {
      throw new Error('Missing installed socket on arm ' + i)
    }

    expect(mount.getObjectByName('Detachable_shears')?.visible).toBe(
      arm.tool === 'shears'
    )
    const ndc = socket.getWorldPosition(new Vector3()).project(view)

    expect(
      Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z))
    ).toBeLessThan(1)
  }

  rig.machine.position.set(0, 0, 0)
  const parked = batchParkedHarvester(rig.machine)

  // Compare all drawn vertices in triangle order for each material stream,
  // including geometries shared by differently posed arms and legs.
  function streams(root: typeof parked, applyPose: boolean) {
    const streams = new Map<string, number[]>()

    root.traverseVisible((part) => {
      if (!(part instanceof Mesh)) {
        return
      }

      const geometry = part.geometry
      const key = [
        part.material.uuid,
        Object.keys(geometry.attributes).sort(),
        Boolean(geometry.index)
      ].join(':')
      const values = streams.get(key) ?? []

      streams.set(key, values)
      const attribute = geometry.attributes.position
      const vector = new Vector3()

      for (let i = 0; i < (geometry.index?.count ?? attribute.count); i++) {
        vector.fromBufferAttribute(attribute, geometry.index?.getX(i) ?? i)
        if (applyPose) {
          vector.applyMatrix4(part.matrixWorld)
        }

        values.push(
          Math.fround(vector.x),
          Math.fround(vector.y),
          Math.fround(vector.z)
        )
      }
    })

    return streams
  }

  const source = streams(rig.machine, true)
  const batches = streams(parked, false)

  expect(batches.size).toBe(source.size)
  for (const [key, values] of source) {
    const actual = batches.get(key)

    expect(actual?.length).toBe(values.length)
    expect(values.every((v, i) => v === actual?.[i])).toBe(true)
  }

  expect(parked.children).toHaveLength(source.size)
  expect(parked.children.length).toBeLessThan(40)
  release(parked)
  release(rig.machine)
  geometry.clear()
})

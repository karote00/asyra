import * as T from 'three'
import { expect, it } from 'vitest'
import { DEFAULT_CONFIGURATION } from '@asyra/fieldscope/farm-configuration'
import { SiteGeometry } from '@asyra/fieldscope/site-geometry'
import {
  buildSiteMeshes,
  INITIAL_VIEW
} from '@asyra/fieldscope/site-projection'
import { selectHarvestStation, separateHarvestFruit } from '../harvester-field'
import { release } from '../arm-bench-view'

it('moves exactly the retained source triangles of one planted Yu-Nu fruit and respects crop visibility', () => {
  const config = { ...DEFAULT_CONFIGURATION, length: 3 }
  const geometry = new SiteGeometry()
  const site = geometry.prepareScene(config, buildSiteMeshes(config, geometry))
  const station = selectHarvestStation(site, config, INITIAL_VIEW)

  if (!station) {
    throw new Error('Missing in-bay station')
  }

  expect(station.origin[2] + station.cameraDepth).toBeGreaterThan(0)
  expect(station.origin[2] + station.cameraDepth).toBeLessThan(config.length)
  const fruit = station.selected

  if (!fruit || !station.target) {
    throw new Error('Expected a ripe fruit')
  }

  expect(site.fruits).toContain(fruit)
  expect(station.target.center.map((v, i) => v + station.origin[i])).toEqual(
    fruit.position
  )
  const world = new T.Scene()
  const { moving: carried } = separateHarvestFruit(site, station)

  world.add(carried)
  const actual = carried.children.flatMap((part) =>
    part instanceof T.Mesh ? [Array.from(part.geometry.index.array)] : []
  )
  const expected = fruit.model.parts.flatMap((part) => {
    const shape = part.shape

    if (shape.kind !== 'triangles') {
      return []
    }

    const indices = part.partitions
      .filter((span) => span.fruitId === fruit.source.id)
      .flatMap((span) =>
        shape.indices.slice(span.indexStart, span.indexStart + span.indexCount)
      )

    return indices.length ? [indices] : []
  })

  expect(actual).toEqual(expected)
  expect(expected.length).toBeGreaterThanOrEqual(2)
  expect(
    selectHarvestStation(site, config, {
      ...INITIAL_VIEW,
      layers: { ...INITIAL_VIEW.layers, tomatoes: false }
    })?.target
  ).toBeNull()
  release(world)
})

it('bends only the selected source tube and restores every ring vertex', () => {
  const config = { ...DEFAULT_CONFIGURATION, length: 3 }
  const geometry = new SiteGeometry()
  const site = geometry.prepareScene(config, buildSiteMeshes(config, geometry))
  const station = selectHarvestStation(site, config, INITIAL_VIEW, true)

  if (!station?.target?.pedicel || !station.selected) {
    throw new Error('Missing source tube')
  }

  const { stem, meshes, updateStem } = separateHarvestFruit(site, station)
  const mesh = stem.children[0]

  if (!(mesh instanceof T.Mesh)) {
    throw new Error('Missing rendered stem')
  }

  stem.updateWorldMatrix(true, true)
  const attribute = mesh.geometry.attributes.position
  const original = Array.from(attribute.array)
  const ringSize = attribute.count / 3

  const position = (i: number) =>
    new T.Vector3()
      .fromBufferAttribute(attribute, i)
      .applyMatrix4(mesh.matrixWorld)

  const before = Array.from({ length: attribute.count }, (_, i) => position(i))
  const joint: [number, number, number] = [0.0004, 0.0001, 0.0007]
  const tip: [number, number, number] = [0.001, 0.0004, 0.0002]
  const neighbours = meshes.filter((m) =>
    m.descriptor.instances?.some(
      (i) => i.position[2] !== station.selected?.plant.position[2]
    )
  )
  const snapshots = neighbours.map((m) => m.descriptor.shape)

  updateStem({ joint, tip })
  for (let i = 0; i < attribute.count; i++) {
    const offset = new T.Vector3()

    if (i >= 2 * ringSize) {
      offset.set(...tip)
    } else if (i >= ringSize) {
      offset.set(...joint)
    }

    expect(position(i).sub(before[i]).distanceTo(offset)).toBeLessThan(1e-7)
  }

  expect(neighbours.length).toBeGreaterThan(0)
  neighbours.forEach((m, i) => expect(m.descriptor.shape).toBe(snapshots[i]))
  updateStem(null)
  expect(Array.from(attribute.array)).toEqual(original)
  release(stem)
})

it('withholds placement when the only wide strips are drains or structural margins', () => {
  const config = {
    ...DEFAULT_CONFIGURATION,
    length: 3,
    strips: [
      { id: 'soil', kind: 'soil' as const, width: 0.6 },
      { id: 'drain', kind: 'drain' as const, width: 1.8 }
    ]
  }
  const geometry = new SiteGeometry()
  const scene = geometry.prepareScene(config, buildSiteMeshes(config, geometry))

  expect(selectHarvestStation(scene, config, INITIAL_VIEW)).toBeUndefined()
})

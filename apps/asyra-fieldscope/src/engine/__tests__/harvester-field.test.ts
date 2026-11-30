import * as T from 'three'
import { expect, it } from 'vitest'
import { DEFAULT_CONFIGURATION } from '../../domain/farm-configuration'
import { SiteGeometry } from '../../render-app/site-geometry'
import { buildSiteMeshes, INITIAL_VIEW } from '../../render-app/site-projection'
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

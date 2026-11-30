import * as T from 'three'
import { expect, it } from 'vitest'
import { DEFAULT_CONFIGURATION } from '../../domain/farm-configuration'
import { SiteGeometry } from '../../render-app/site-geometry'
import { buildSiteMeshes, INITIAL_VIEW } from '../../render-app/site-projection'
import { selectHarvestStation, mountHarvestField } from '../harvester-field'
import { release } from '../arm-bench-view'

it('moves exactly the retained source triangles of one planted Yu-Nu fruit and respects crop visibility', () => {
  const config = { ...DEFAULT_CONFIGURATION, length: 3 }
  const geometry = new SiteGeometry()
  const site = geometry.prepareScene(config, buildSiteMeshes(config, geometry))
  const station = selectHarvestStation(site, config.width, INITIAL_VIEW)
  const fruit = station.selected

  if (!fruit || !station.target) {
    throw new Error('Expected a ripe fruit')
  }

  expect(site.fruits).toContain(fruit)
  expect(station.target.center.map((v, i) => v + station.origin[i])).toEqual(
    fruit.position
  )
  const world = new T.Scene()
  const carried = mountHarvestField(world, site, INITIAL_VIEW, station)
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
    selectHarvestStation(site, config.width, {
      ...INITIAL_VIEW,
      layers: { ...INITIAL_VIEW.layers, tomatoes: false }
    }).target
  ).toBeNull()
  release(world)
})

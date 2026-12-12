import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { DEFAULT_CONFIGURATION } from '@asyra/fieldscope/farm-configuration'
import { SiteGeometry } from '@asyra/fieldscope/site-geometry'
import { buildSiteMeshes } from '@asyra/fieldscope/site-projection'

it('preserves both planted scenes and exposes botanical fruit without tool instructions', () => {
  const geometry = new SiteGeometry()
  const summaries = []
  let withInstructions = 0

  for (const length of [50, 30]) {
    const config = { ...DEFAULT_CONFIGURATION, length }
    const scene = geometry.prepareScene(
      config,
      buildSiteMeshes(config, geometry)
    )
    const ordered = createHash('sha256')

    for (const plant of scene.plants) {
      ordered.update(
        JSON.stringify([plant.id, plant.species, plant.variant, plant.position])
      )
    }

    for (const fruit of scene.fruits) {
      if ('cutSite' in fruit.source) {
        withInstructions++
      }

      ordered.update(
        JSON.stringify([
          fruit.id,
          fruit.source.maturity,
          fruit.position.map((v) => Math.round(v * 1e6))
        ])
      )
    }

    summaries.push([
      length,
      scene.plants.length,
      scene.fruits.length,
      scene.meshes.length,
      ordered.digest('hex')
    ])
    expect(geometry.getScene()).toBe(scene)
  }

  expect(summaries).toEqual([
    [
      50,
      5952,
      104111,
      296,
      '8fb9beb2ad8cacf2fcd4e21f0417463162e5df8d65aceeab2cfd24b7191e890b'
    ],
    [
      30,
      3552,
      62171,
      282,
      '143dc4fe2a2a8b4bebf0c8e3a1b6c0362ae80deefb02b7b3de6f16e5aa0755d7'
    ]
  ])
  expect(withInstructions).toBe(0)
})

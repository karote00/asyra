import { describe, it, expect, vi } from 'vitest'
import {
  readFarm,
  writeFarm,
  DEFAULT_CONFIGURATION,
  createCropPositions,
  SiteGeometry,
  buildSiteMeshes
} from '../src'
import * as crops from '../src/domain/crop-layout'

describe('FieldScope scene handoff', () => {
  it('restores the ordered planting in metres without exporting session data', async () => {
    const input = { ...DEFAULT_CONFIGURATION, session: { active: true } }
    const doc = await writeFarm(input)
    const result = await readFarm(JSON.parse(JSON.stringify(doc)))

    expect(result).toEqual(DEFAULT_CONFIGURATION)
    expect(result).not.toHaveProperty('session')
    expect(Object.isFrozen(result.strips[0])).toBe(true)
    const positions = createCropPositions(result)

    expect(positions).toHaveLength(5952)
    expect(positions).toEqual(createCropPositions(DEFAULT_CONFIGURATION))
    expect(new Set(positions.map((p) => p.id)).size).toBe(positions.length)
  })

  it('refuses a mismatched generator, coordinate system, invalid input or changed contents', async () => {
    const doc = await writeFarm(DEFAULT_CONFIGURATION)

    for (const key of ['generator', 'format', 'frame']) {
      await expect(readFarm({ ...doc, [key]: 'other' })).rejects.toThrow(
        'Incompatible'
      )
    }

    await expect(
      readFarm({ ...doc, configuration: { ...doc.configuration, length: 27 } })
    ).rejects.toThrow('content changed')
    await expect(
      writeFarm({ ...DEFAULT_CONFIGURATION, width: -5 })
    ).rejects.toThrow()
    expect(await readFarm(doc)).toEqual(DEFAULT_CONFIGURATION)
  })

  it('reuses a prepared scene until a new planting supersedes it', async () => {
    const generate = vi.spyOn(crops, 'createCropPositions')
    const owner = new SiteGeometry()
    const input = await readFarm(
      await writeFarm({ ...DEFAULT_CONFIGURATION, length: 3 })
    )

    try {
      const meshes = buildSiteMeshes(input, owner)
      const scene = owner.prepareScene(input, meshes)

      expect(scene.fruits.length).toBeGreaterThan(0)
      for (const model of new Set(scene.fruits.map((fruit) => fruit.model))) {
        for (const fruit of model.fruits) {
          expect(Object.keys(fruit).sort()).toEqual(
            [
              'id',
              'center',
              'length',
              'radius',
              'maturity',
              'occlusion',
              'ripeness',
              'spineCount',
              ...('growthStage' in fruit ? ['growthStage'] : [])
            ].sort()
          )
        }
      }

      expect(owner.getScene()).toBe(scene)
      expect(owner.prepareScene(input, meshes)).toBe(scene)
      expect(generate).toHaveBeenCalledTimes(1)
      const changed = { ...input, length: 4 }
      const replacement = owner.prepareScene(
        changed,
        buildSiteMeshes(changed, owner)
      )

      expect(generate).toHaveBeenCalledTimes(2)
      expect(owner.isCurrentScene(scene)).toBe(false)
      expect(replacement.plants.length).toBeGreaterThan(scene.plants.length)
      owner.clear()
      expect(owner.isCurrentScene(replacement)).toBe(false)
    } finally {
      generate.mockRestore()
      owner.clear()
    }
  })
})

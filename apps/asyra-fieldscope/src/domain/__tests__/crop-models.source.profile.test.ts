import { expect, it } from 'vitest'
import {
  createCropModels,
  type CropSourceAnatomyRole
} from '@asyra/fieldscope/crop-models'

it('builds 20 distinct botanical models for each cultivar with finite reusable geometry', () => {
  const models = createCropModels({ netTop: 3, netBottom: 0.45 })

  expect(models).toHaveLength(40)
  for (const species of ['cucumber-1914', 'tomato-yu-nu']) {
    const selected = models.filter((m) => m.species === species)

    expect(new Set(selected.map((m) => JSON.stringify(m.parts))).size).toBe(20)
    expect(new Set(selected.map((m) => m.height)).size).toBe(20)
    for (const model of selected) {
      expect(model.height).toBeGreaterThan(1.8)
      expect(model.height).toBeLessThan(3)
      expect(model.parts.length).toBe(7)
      expect(model.fruits.some((f) => f.maturity === 'ripe')).toBe(true)
      expect(model.fruits.some((f) => f.maturity === 'green')).toBe(true)
      for (const part of model.parts) {
        expect(part.shape.positions.every(Number.isFinite)).toBe(true)
        expect(
          part.shape.indices.every(
            (i) => i >= 0 && i < part.shape.positions.length / 3
          )
        ).toBe(true)
      }

      if (species === 'cucumber-1914') {
        expect(model.tendrilCount).toBe(model.leafCount)
        expect(model.leafletCount).toBe(model.leafCount)
        for (const fruit of model.fruits.filter((f) => f.maturity === 'ripe')) {
          expect(fruit.length).toBeGreaterThanOrEqual(0.2)
          expect(fruit.length).toBeLessThanOrEqual(0.24)
          expect(fruit.length / (fruit.radius * 2)).toBeGreaterThan(6)
        }
      } else {
        expect(model.leafletCount).toBe(model.leafCount * 7)
        expect(model.fruits.length).toBeGreaterThanOrEqual(15)
        for (const fruit of model.fruits) {
          expect(fruit.length / (fruit.radius * 2)).toBeGreaterThan(1.5)
        }
      }
    }
  }

  expect(createCropModels({ netTop: 3, netBottom: 0.45 })).toEqual(models)
})

it('authors exact source anatomy only for emitted leaf blades, vein ribbons and cucumber hairs', () => {
  const expectedRoles = new Set<CropSourceAnatomyRole>([
    'leaf-blade',
    'leaf-vein-ribbon',
    'leaf-hair'
  ])

  for (const model of createCropModels({ netTop: 3, netBottom: 0.45 })) {
    for (const part of model.parts) {
      const anatomy = part.sourceAnatomy

      if (!anatomy) {
        expect(['stems', 'green', 'turning', 'ripe', 'flowers']).toContain(
          part.id
        )
        continue
      }

      expect(anatomy.format).toBe('crop-source-anatomy/1')
      expect(Object.isFrozen(anatomy)).toBe(true)
      expect(Object.isFrozen(anatomy.patches)).toBe(true)
      expect(new Set(anatomy.patches.map(({ id }) => id)).size).toBe(
        anatomy.patches.length
      )
      for (const patch of anatomy.patches) {
        expect(expectedRoles.has(patch.role)).toBe(true)
        expect(patch.id).toBe(patch.source.id)
        expect(part.regions).toContain(patch.source.region)
        expect(Object.isFrozen(patch)).toBe(true)
        expect(Object.isFrozen(patch.source)).toBe(true)
        expect(Object.isFrozen(patch.source.ranges)).toBe(true)
        for (const range of patch.source.ranges) {
          expect(Object.isFrozen(range)).toBe(true)
          expect(range.indexStart % 3).toBe(0)
          expect(range.indexCount % 3).toBe(0)
          expect(range.indexStart).toBeGreaterThanOrEqual(
            patch.source.region.indexStart
          )
          expect(range.indexStart + range.indexCount).toBeLessThanOrEqual(
            patch.source.region.indexStart + patch.source.region.indexCount
          )
        }
      }

      const roles = new Set(anatomy.patches.map(({ role }) => role))

      expect(part.id === 'foliage' ? roles.has('leaf-blade') : false).toBe(
        part.id === 'foliage'
      )
      expect(part.id === 'veins' ? roles.has('leaf-vein-ribbon') : false).toBe(
        part.id === 'veins'
      )
      expect(roles.has('leaf-hair')).toBe(
        model.species === 'cucumber-1914' && part.id === 'foliage'
      )
    }

    const stems = model.parts.find(({ id }) => id === 'stems')

    expect(stems?.sourceAnatomy).toBeUndefined()
    expect(stems?.patches.some(({ role }) => role === 'plant-pedicel')).toBe(
      true
    )
    for (const part of model.parts) {
      const distant = part.distantSourceAnatomy

      if (!distant) {
        continue
      }

      expect(distant.patches.every(({ role }) => role !== 'leaf-hair')).toBe(
        true
      )
      expect(
        distant.patches.every(({ source }) =>
          part.distantRegions?.includes(source.region)
        )
      ).toBe(true)
    }
  }
})
it('regenerates the model envelope for a changed net height', () => {
  const short = createCropModels({ netTop: 0.5, netBottom: 0.1 })

  expect(short.every((m) => m.height < 0.5)).toBe(true)
  expect(
    short.every((m) =>
      m.parts.every((p) => p.shape.positions.every(Number.isFinite))
    )
  ).toBe(true)
})

it('creates actual leaf occlusion and places net-side fruit behind a horizontal strand', async () => {
  const {
    BufferGeometry,
    Float32BufferAttribute,
    Mesh,
    MeshBasicMaterial,
    DoubleSide,
    Raycaster,
    Vector3
  } = await import('three')
  const models = createCropModels({ netTop: 3, netBottom: 0.45 })

  for (const species of ['cucumber-1914', 'tomato-yu-nu']) {
    const covered = models.find((m) => m.species === species && m.variant === 0)

    if (!covered) {
      throw new Error('Missing covered model')
    }

    const fruit = covered.fruits.find((f) => f.occlusion === 'leaf')

    if (!fruit) {
      throw new Error('Missing leaf-covered fruit')
    }

    const shape = covered.parts[1].shape
    const geometry = new BufferGeometry()

    geometry.setAttribute(
      'position',
      new Float32BufferAttribute(shape.positions, 3)
    )
    geometry.setIndex(shape.indices)
    const material = new MeshBasicMaterial({ side: DoubleSide })
    const mesh = new Mesh(geometry, material)

    mesh.updateMatrixWorld()
    const ray = new Raycaster(
      new Vector3(fruit.center[0] + 1, fruit.center[1], fruit.center[2]),
      new Vector3(-1, 0, 0)
    )

    expect(
      ray
        .intersectObject(mesh)
        .some((hit) => hit.point.x > fruit.center[0] + fruit.radius)
    ).toBe(true)
    geometry.dispose()
    material.dispose()
    const netFruit = models
      .filter((m) => m.species === species)
      .flatMap((m) => m.fruits)
      .filter((f) => f.occlusion === 'net')

    expect(netFruit.length).toBeGreaterThan(0)
    for (const value of netFruit) {
      expect(value.center[0] + value.radius).toBeLessThan(-0.06)
      expect((value.center[1] - 0.45) / 0.15).toBeCloseTo(
        Math.round((value.center[1] - 0.45) / 0.15)
      )
    }
  }
})

it('retains a bounded distant representation without per-plant geometry expansion', () => {
  for (const model of createCropModels({ netTop: 3, netBottom: 0.45 })) {
    let full = 0,
      distant = 0

    for (const part of model.parts) {
      if (!part.distantShape) {
        throw new Error('Missing distant shape')
      }

      expect(part.distantShape.positions.every(Number.isFinite)).toBe(true)
      full += part.shape.indices.length / 3
      distant += part.distantShape.indices.length / 3
    }

    expect(distant).toBeLessThan(full * 0.4)
  }
})

it('gives Yu-Nu fruit rounded elliptical ends and spatially uneven ripening on one fruit', () => {
  const model = createCropModels({ netTop: 3, netBottom: 0.45 }).find(
    (m) => m.species === 'tomato-yu-nu' && m.variant === 2
  )

  if (!model) {
    throw new Error('Missing tomato')
  }

  const fruit = model.fruits[0],
    shape = model.parts[5].shape
  const colors = new Set<string>()
  let samples = 0

  for (let i = 0; i < shape.positions.length; i += 3) {
    const x = (shape.positions[i] - fruit.center[0]) / fruit.radius
    const y = (shape.positions[i + 1] - fruit.center[1]) / (fruit.length / 2)
    const z = (shape.positions[i + 2] - fruit.center[2]) / fruit.radius

    if (Math.abs(x) > 1.01 || Math.abs(y) > 1.01 || Math.abs(z) > 1.01) {
      continue
    }

    expect(x * x + y * y + z * z).toBeCloseTo(1, 5)
    colors.add(
      shape.colors
        ?.slice(i, i + 3)
        .map((v) => v.toFixed(4))
        .join(',') ?? 'missing'
    )
    samples++
  }

  expect(samples).toBeGreaterThan(20)
  expect(colors.size).toBeGreaterThan(10)
})

it('grows fine pale spines from every cucumber skin', () => {
  const models = createCropModels({ netTop: 3, netBottom: 0.45 }).filter(
    (m) => m.species === 'cucumber-1914'
  )

  for (const model of models) {
    expect(model.fruits.every((f) => f.spineCount === 84)).toBe(true)
    for (const part of model.parts.slice(3, 6)) {
      expect(part.shape.colors?.length).toBe(part.shape.positions.length)
      expect(
        part.shape.colors?.some((value, i) => i % 3 === 0 && value > 0.5)
      ).toBe(true)
    }
  }
})

it('gives every leaf a spatially varying green surface at both detail levels', () => {
  for (const model of createCropModels({ netTop: 3, netBottom: 0.45 })) {
    for (const shape of [model.parts[1].shape, model.parts[1].distantShape]) {
      if (!shape) {
        throw new Error('Missing leaf shape')
      }

      expect(shape.colors?.length).toBe(shape.positions.length)
      const colors = new Set<string>()

      for (let i = 0; i < (shape.colors?.length ?? 0); i += 3) {
        const color = shape.colors?.slice(i, i + 3) ?? []

        expect(color[1]).toBeGreaterThan(color[0])
        expect(color[1]).toBeGreaterThan(color[2])
        colors.add(color.map((v) => v.toFixed(4)).join(','))
      }

      expect(colors.size).toBeGreaterThan(10)
    }
  }
})

it('includes five cucumber growth stages with expanding fruit and attached flowers', () => {
  for (const model of createCropModels({ netTop: 3, netBottom: 0.45 }).filter(
    (m) => m.species === 'cucumber-1914'
  )) {
    const stages = [
      'flowering',
      'young',
      'expanding',
      'near-harvest',
      'harvestable'
    ]
    let previousLength = 0,
      previousRadius = 0

    for (const stage of stages) {
      const fruit = model.fruits.find((f) => f.growthStage === stage)

      expect(fruit, stage).toBeDefined()
      if (!fruit) {
        throw new Error('Missing growth stage')
      }

      expect(fruit.length).toBeGreaterThan(previousLength)
      expect(fruit.radius).toBeGreaterThan(previousRadius)
      previousLength = fruit.length
      previousRadius = fruit.radius
      const tipY = fruit.center[1] - fruit.length / 2
      const flower = model.parts[6].shape.positions

      expect(
        flower.some(
          (x, i) =>
            i % 3 === 0 &&
            Math.abs(x - fruit.center[0]) < 0.025 &&
            Math.abs(flower[i + 2] - fruit.center[2]) < 0.025 &&
            flower[i + 1] < tipY &&
            flower[i + 1] > tipY - 0.04
        )
      ).toBe(true)
    }

    expect(model.fruits.some((f) => f.length < 0.05)).toBe(true)
    expect(model.stemHairCount).toBeGreaterThan(300)
    expect(model.leafHairCount).toBeGreaterThan(model.leafCount * 40)
  }
})

it('represents delayed harvest on attached fruit with two intermediate sizes before oversized fruit', () => {
  const fruits = createCropModels({ netTop: 3, netBottom: 0.45 })
    .filter((m) => m.species === 'cucumber-1914')
    .flatMap((m) => m.fruits)

  for (const [stage, length, diameter] of [
    ['overgrown-early', 0.26, 0.045],
    ['overgrown-late', 0.28, 0.062],
    ['oversized', 0.3, 0.08]
  ] as const) {
    const matches = fruits.filter((fruit) => fruit.growthStage === stage)

    expect(matches.length).toBeGreaterThan(0)
    for (const fruit of matches) {
      expect(fruit.length).toBeCloseTo(length)
      expect(fruit.radius * 2).toBeCloseTo(diameter)
      expect(fruit.maturity).toBe('overgrown')
    }
  }
})

it('bounds full cucumber geometry while retaining all growth stages and bristled surfaces', () => {
  for (const model of createCropModels({ netTop: 3, netBottom: 0.45 }).filter(
    (m) => m.species === 'cucumber-1914'
  )) {
    const vertices = model.parts.reduce(
      (sum, part) => sum + part.shape.positions.length / 3,
      0
    )

    expect(vertices).toBeLessThan(18000)
  }
})

it('maps a shared detailed leaf surface onto every cucumber blade at both detail levels', () => {
  const models = createCropModels({ netTop: 3, netBottom: 0.45 }).filter(
    (m) => m.species === 'cucumber-1914'
  )
  const surface = models[0].parts[1].surface

  expect(surface).toBeDefined()
  for (const model of models) {
    const part = model.parts[1]

    expect(part.surface).toBe(surface)
    for (const shape of [part.shape, part.distantShape]) {
      if (!shape) {
        throw new Error('Missing leaf shape')
      }

      expect(shape.uvs?.length).toBe((shape.positions.length / 3) * 2)
      expect(shape?.uvs?.every(Number.isFinite)).toBe(true)
    }
  }
})

it.each([1.5, 3, 4.5])(
  'places older larger fruit below younger fruit at net height %s',
  (netTop) => {
    for (const model of createCropModels({
      netTop,
      netBottom: 0.15 * netTop
    })) {
      const sorted = [...model.fruits].sort((a, b) => a.center[1] - b.center[1])
      const band = Math.max(1, Math.floor(sorted.length / 3))
      const lower = sorted.slice(0, band),
        upper = sorted.slice(-band)

      const average = (items: typeof sorted, key: 'ripeness' | 'length') =>
        items.reduce((sum, fruit) => sum + fruit[key], 0) / items.length

      expect(
        average(lower, 'ripeness'),
        `${model.species} variant ${model.variant}`
      ).toBeGreaterThan(average(upper, 'ripeness') + 0.4)
      expect(average(lower, 'length')).toBeGreaterThan(
        average(upper, 'length') * 1.15
      )
      if (model.species === 'cucumber-1914') {
        expect(sorted.at(-1)?.growthStage).toBe('flowering')
        expect([
          'harvestable',
          'overgrown-early',
          'overgrown-late',
          'oversized'
        ]).toContain(sorted[0].growthStage)
      } else {
        expect(lower.some((fruit) => fruit.maturity === 'ripe')).toBe(true)
        expect(upper.some((fruit) => fruit.maturity === 'green')).toBe(true)
      }
    }
  }
)

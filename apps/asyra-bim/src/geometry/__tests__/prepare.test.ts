import { describe, it, expect } from 'vitest'
import { GeometryPreparation } from '../prepare.js'
import { defaultMember } from '../../domain/member.js'

describe('geometry preparation lifetime', () => {
  it('reuses unchanged shape output for pose, name and material but invalidates dimension edits', () => {
    const owner = new GeometryPreparation()
    const initial = owner.prepare(defaultMember)
    const pose = owner.prepare(
      {
        ...defaultMember,
        position: [10, 20, 30],
        fill: { kind: 'solid', color: '#ff0000', opacity: 0.5 },
        name: 'Moved'
      },
      initial
    )

    expect(pose.shape).toBe(initial.shape)
    expect(owner.builds).toBe(1)
    const changed = owner.prepare(
      {
        ...defaultMember,
        geometry: {
          kind: 'prism',
          width: 1,
          depth: 1,
          height: 6,
          topWidth: 1,
          topDepth: 1
        }
      },
      pose
    )

    expect(changed.shape).not.toBe(initial.shape)
    expect(owner.builds).toBe(2)
    expect(new GeometryPreparation().prepare(defaultMember).shape).not.toBe(
      initial.shape
    )
  })
})

it('identifies geometry by semantic values rather than JSON field order', () => {
  const owner = new GeometryPreparation(),
    before = owner.prepare(defaultMember)
  const geometry = Object.fromEntries(
    Object.entries(defaultMember.geometry).reverse()
  ) as typeof defaultMember.geometry
  const after = owner.prepare({ ...defaultMember, geometry }, before)

  expect(after.shape).toBe(before.shape)
  expect(owner.builds).toBe(1)
})

it('retains admitted shape receipts so downstream pose projections do not reread coordinates', async () => {
  const { readSpatialDescriptor } =
    await import('@asyra/preset/spatial-contract')
  const owner = new GeometryPreparation()
  const instrumented = owner as unknown as {
    build(g: typeof defaultMember.geometry): import('../solids.js').SolidMesh
  }
  const derive = instrumented.build.bind(owner)
  let coordinateReads = 0

  instrumented.build = (g) => {
    const shape = derive(g)

    return {
      ...shape,
      positions: new Proxy(shape.positions, {
        get(target, key, receiver) {
          if (typeof key === 'string' && /^\d+$/.test(key)) {
            coordinateReads++
          }

          return Reflect.get(target, key, receiver)
        }
      })
    }
  }

  const receipt = owner.prepare(defaultMember)

  expect(coordinateReads).toBeGreaterThan(0)
  coordinateReads = 0
  const descriptor = readSpatialDescriptor({
    kind: 'mesh',
    shape: receipt.shape,
    position: [1, 2, 3],
    rotation: [0, 0, 0, 1],
    color: 0xffffff,
    opacity: 1,
    wireframe: false,
    selectable: true
  })

  expect(coordinateReads).toBe(0)
  expect(descriptor.kind === 'mesh' && descriptor.shape).toBe(receipt.shape)
  for (let i = 1; i <= 20; i++) {
    expect(
      owner.prepare({ ...defaultMember, scale: [1 + i / 10, 2, 3] }, receipt)
        .shape
    ).toBe(receipt.shape)
  }

  expect(coordinateReads).toBe(0)
  expect(owner.builds).toBe(1)
})

it('prepares identical members once while preserving exact geometry', () => {
  const owner = new GeometryPreparation()
  const started = performance.now()
  const receipts = Array.from({ length: 1000 }, (_, i) =>
    owner.prepare({
      ...defaultMember,
      position: [i, 0, 0],
      name: `Member ${i}`
    })
  )
  const elapsedMs = performance.now() - started

  console.info(
    JSON.stringify({
      workload: 'identical-member-preparation',
      members: 1000,
      builds: owner.builds,
      elapsedMs
    })
  )
  expect(
    receipts.every(
      (receipt) =>
        JSON.stringify(receipt.shape) === JSON.stringify(receipts[0].shape)
    )
  ).toBe(true)
  expect(owner.builds).toBe(1)
  expect(new Set(receipts.map((receipt) => receipt.shape)).size).toBe(1)
})

it('bounds retained shape payloads and rejects reuse after disposal', () => {
  const owner = new GeometryPreparation(2500)
  const first = owner.prepare(defaultMember)
  const changed = {
    ...defaultMember,
    geometry: { ...defaultMember.geometry, height: 8 }
  }

  owner.prepare(changed)
  expect(owner.retainedBytes).toBeLessThanOrEqual(2500)
  const rebuilt = owner.prepare(defaultMember)

  expect(rebuilt.shape).toEqual(first.shape)
  expect(rebuilt.shape).not.toBe(first.shape)
  expect(owner.builds).toBe(3)
  owner.dispose()
  expect(owner.retainedBytes).toBe(0)
  expect(() => owner.prepare(defaultMember)).toThrow('disposed')
})

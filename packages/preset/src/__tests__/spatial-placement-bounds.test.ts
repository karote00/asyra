// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { SpatialBoundsOwner } from '../spatial.js'
import type { SpatialQuaternion } from '../spatial-contract.js'

const placement = () => ({
  shape: { kind: 'box' as const, size: [2, 4, 6] as const },
  position: [0, 0, 0] as const,
  rotation: [0, 0, 0, 1] as SpatialQuaternion
})

it('admits position bounds deltas without constructing temporary field and validation Sets', () => {
  const owner = new SpatialBoundsOwner()

  owner.updatePlacement('one', placement())
  const NativeSet = globalThis.Set
  const allocations = vi.spyOn(globalThis, 'Set')

  allocations.mockImplementation(function (values) {
    return new NativeSet(values)
  })

  let bounds: ReturnType<SpatialBoundsOwner['updatePlacement']> | undefined

  try {
    for (let index = 1; index <= 128; index++) {
      bounds = owner.updatePlacement('one', { position: [index, 2, 3] })
    }

    expect(allocations.mock.calls.length).toBe(0)
  } finally {
    allocations.mockRestore()
    owner.dispose()
  }

  expect(bounds).toEqual({ min: [127, 0, 0], max: [129, 4, 6] })
})

it('updates only supplied placement fields, reusing the linear transform and local bounds', () => {
  const owner = new SpatialBoundsOwner()
  let reads = 0
  const input = placement()

  input.rotation = new Proxy(input.rotation, {
    get(target, key, receiver) {
      reads++

      return Reflect.get(target, key, receiver)
    }
  })
  expect(owner.updatePlacement('one', input)).toEqual({
    min: [-1, -2, -3],
    max: [1, 2, 3]
  })
  reads = 0
  const rotationValidation = vi.spyOn(Math, 'hypot')
  const next = [10, 20, 30] as const

  try {
    expect(owner.updatePlacement('one', { position: next })).toEqual({
      min: [9, 18, 27],
      max: [11, 22, 33]
    })
    expect(reads).toBe(0)
    expect(rotationValidation).not.toHaveBeenCalled()
    expect(owner.updatePlacement('one', { position: [0, 0, 0] })).toEqual({
      min: [-1, -2, -3],
      max: [1, 2, 3]
    })
  } finally {
    rotationValidation.mockRestore()
    owner.dispose()
  }
})

it('recomputes affected affine extents and preserves accepted state on rejection', () => {
  const owner = new SpatialBoundsOwner()

  owner.updatePlacement('one', placement())
  const rotation = [0, 0, Math.SQRT1_2, Math.SQRT1_2] as const
  const result = owner.updatePlacement('one', {
    position: [1, 2, 3],
    rotation,
    scale: [2, 3, 4]
  })

  result.min.forEach((value, i) =>
    expect(value).toBeCloseTo([-5, 0, -9][i], 12)
  )
  result.max.forEach((value, i) => expect(value).toBeCloseTo([7, 4, 15][i], 12))
  expect(() =>
    owner.updatePlacement('one', { position: [99, 0, 0], scale: [1, 0, 1] })
  ).toThrow()
  expect(owner.updatePlacement('one', {})).toEqual(result)
  expect(() =>
    owner.updatePlacement('one', {
      position: [99, 0, 0],
      scale: [Number.MAX_VALUE, Number.MAX_VALUE, 1]
    })
  ).toThrow(/Nonfinite/)
  expect(owner.updatePlacement('one', {})).toEqual(result)
  expect(() => owner.updatePlacement('one', { color: 0 } as never)).toThrow()
  owner.removePlacement('one')
  expect(() => owner.updatePlacement('one', { position: [0, 0, 0] })).toThrow()
  expect(owner.updatePlacement('one', placement())).toEqual({
    min: [-1, -2, -3],
    max: [1, 2, 3]
  })
  owner.dispose()
  expect(() => owner.updatePlacement('one', placement())).toThrow(/disposed/)
})

it('retains linear extents across translations and rebuilds them after shape changes', () => {
  const owner = new SpatialBoundsOwner()
  const input = placement()

  owner.updatePlacement('one', input)
  const absolute = vi.spyOn(Math, 'abs')
  let translated: ReturnType<SpatialBoundsOwner['updatePlacement']> | undefined

  try {
    for (let sample = 0; sample < 128; sample++) {
      translated = owner.updatePlacement('one', {
        position: [sample, sample * 2, -sample]
      })
    }

    const linearWork = absolute.mock.calls.length

    expect(linearWork).toBe(0)
    expect(translated).toEqual({ min: [126, 252, -130], max: [128, 256, -124] })
    owner.updatePlacement('one', { shape: { kind: 'box', size: [8, 10, 12] } })
    expect(owner.updatePlacement('one', { position: [0, 0, 0] })).toEqual({
      min: [-4, -5, -6],
      max: [4, 5, 6]
    })
  } finally {
    absolute.mockRestore()
    owner.dispose()
  }
})

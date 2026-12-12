// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { validateSpatialDescriptorFields } from '../spatial/descriptor-validation.js'
import {
  readSpatialDescriptor,
  updateSpatialDescriptor
} from '../spatial-contract.js'

const mesh = () =>
  readSpatialDescriptor({
    kind: 'mesh',
    position: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    shape: { kind: 'box', size: [2, 4, 6] },
    color: 0xffffff,
    opacity: 1,
    wireframe: false,
    selectable: true
  })

const camera = () =>
  readSpatialDescriptor({
    kind: 'camera',
    position: [0, 0, 10],
    target: [0, 0, 0],
    up: [0, 1, 0],
    fov: 50,
    near: 0.1,
    far: 100
  })

it('admits a kind transition as a complete descriptor rather than trusting fields of the previous kind', () => {
  const previous = mesh()

  expect(() => updateSpatialDescriptor(previous, { kind: 'camera' })).toThrow()
  const next = updateSpatialDescriptor(previous, {
    kind: 'camera',
    position: [0, 0, 10],
    target: [0, 0, 0],
    fov: 50,
    near: 0.1,
    far: 100
  })

  expect(next).toEqual(readSpatialDescriptor(next))
  expect(next).not.toHaveProperty('shape')
  expect(previous.kind).toBe('mesh')
})

it('checks camera field dependencies atomically and normalizes a changed up vector', () => {
  const previous = camera()

  for (const patch of [
    { near: 200 },
    { far: 0.01 },
    { target: [0, 1, 10] },
    { position: [0, 0, 0] }
  ]) {
    expect(() => updateSpatialDescriptor(previous, patch)).toThrow()
  }

  expect(updateSpatialDescriptor(previous, { up: [0, 4, 0] })).toMatchObject({
    up: [0, 1, 0]
  })
  expect(
    updateSpatialDescriptor(previous, { near: 200, far: 300 })
  ).toMatchObject({ near: 200, far: 300 })
  expect(previous).toEqual(camera())
})

it('preserves whole-input results, clears optional values and rejects invalid later fields without changing prior data', () => {
  const previous = mesh()
  const patch = { position: [5, 2, 7], color: 0x336677, roughness: 0.9 }
  const next = updateSpatialDescriptor(previous, patch)

  expect(next).toEqual(readSpatialDescriptor({ ...previous, ...patch }))
  expect(updateSpatialDescriptor(next, { roughness: undefined })).toMatchObject(
    { roughness: 0.65 }
  )
  expect(
    updateSpatialDescriptor(next, { position: [5, 2, 7], color: 0x336677 })
  ).toBe(next)
  expect(() =>
    updateSpatialDescriptor(next, { position: [9, 8, 7], opacity: 2 })
  ).toThrow()
  expect(next.position).toEqual([5, 2, 7])
  expect(() => updateSpatialDescriptor(next, { misspelled: 1 })).toThrow()
})

it('keeps representation dependencies valid when an instance field is removed', () => {
  const previous = readSpatialDescriptor({
    ...mesh(),
    instances: [{ id: 'one', position: [0, 0, 0], rotation: [0, 0, 0, 1] }],
    distant: { shape: { kind: 'box', size: [2, 4, 6] }, maxError: 0.1 }
  })

  expect(() =>
    updateSpatialDescriptor(previous, { instances: undefined })
  ).toThrow()
  expect(
    updateSpatialDescriptor(previous, {
      instances: undefined,
      distant: undefined
    })
  ).toMatchObject({ instances: undefined, distant: undefined })
})

it('routes a position detail to its rules without scanning unrelated field membership', () => {
  const fields = new Set(['position'])
  const has = vi.spyOn(fields, 'has')

  validateSpatialDescriptorFields({ kind: 'mesh', position: [1, 2, 3] }, fields)
  expect(has).not.toHaveBeenCalled()
  expect(() =>
    validateSpatialDescriptorFields(
      { kind: 'mesh', position: [NaN, 2, 3] },
      fields
    )
  ).toThrow()
})

it.each([
  ['position', [0, NaN, 0]],
  ['rotation', [0, 0, 0, 2]],
  ['scale', [1, 0, 1]],
  ['color', -1],
  ['opacity', 2],
  ['wireframe', 'yes'],
  ['selectable', 1],
  ['castShadow', 0],
  ['receiveShadow', null],
  ['roughness', -1],
  ['metalness', 2],
  ['emissive', 0x1000000],
  ['emissiveIntensity', -1],
  ['environmentIntensity', Infinity],
  ['optics', { transmission: 2 }]
])(
  'preserves complete admission rejection for the supplied %s field',
  (key, value) => {
    const previous = mesh()
    const patch = { [key as string]: value }

    expect(() => readSpatialDescriptor({ ...previous, ...patch })).toThrow()
    expect(() => updateSpatialDescriptor(previous, patch)).toThrow()
    expect(previous).toEqual(mesh())
  }
)

it('runs a cross-field rule once for overlapping camera dependencies', () => {
  const source = camera()
  let directionReads = 0
  const value = {
    ...source,

    get up() {
      directionReads++

      return [0, 1, 0]
    }
  }

  validateSpatialDescriptorFields(value, new Set(['up', 'target', 'position']))
  expect(directionReads).toBe(1)
  expect(() =>
    validateSpatialDescriptorFields(
      { ...value, target: null },
      new Set(['up', 'target'])
    )
  ).toThrow('Invalid perspective camera')
})

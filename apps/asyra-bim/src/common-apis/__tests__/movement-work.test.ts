import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import type { MemberGeometry } from '../../render-layers/member-geometry.js'
import { defaultMember } from '../../domain/member.js'
import { createMemberCommands } from '../members.js'
import { modelingOperation } from '../modeling-gesture.js'
import { movementTargets } from '../member-movement.js'
import {
  MemberPropertyOwners,
  coordinateKeys
} from '../../domain/member-properties.js'
import { readMemberSource } from '../member-source.js'

const runTransaction: Core['runTransaction'] = (operation) => operation()

it('reads only the ordered numeric roots once at gesture admission and preserves presentation overrides', () => {
  const read = vi.fn(() =>
    [
      [1, 4],
      [2, 5],
      [3, 6]
    ].map((axis) => Float64Array.from(axis))
  )
  const inspect = vi.fn(() => [])
  const core = {
    readElementPropertyValues: read,
    readElementPropertyTargets: inspect
  } as unknown as Core
  const model = {
    rows: new Map([
      ['a', { member: { position: [4, 5, 6] } }],
      ['b', { member: { position: [1, 90, 3] } }]
    ]),
    hierarchy: { isLocked: () => false }
  } as unknown as MemberGeometry

  const check = vi.spyOn(model.rows, 'has')
  const get = vi.spyOn(model.rows, 'get')
  const targets = movementTargets(core, model, ['b', 'a'])

  expect(read).toHaveBeenCalledExactlyOnceWith(
    ['b', 'a'],
    MemberPropertyOwners.position.slot,
    coordinateKeys
  )
  expect(inspect).not.toHaveBeenCalled()
  expect(check).not.toHaveBeenCalled()
  expect(get.mock.calls.flat()).toEqual(['b', 'a'])
  get.mockRestore()
  check.mockRestore()
  expect(targets).toEqual([
    { elementId: 'b', authored: [1, 2, 3], presented: [1, 90, 3] },
    { elementId: 'a', authored: [4, 5, 6], presented: [4, 5, 6] }
  ])
  expect(targets[1].authored).toBe(targets[1].presented)
})

it('uses the canonical owner result as the authored gesture baseline without readmission', () => {
  const core = {
    readElementPropertyTargets: () => [{ effective: { x: 1, y: 2, z: 3 } }]
  } as unknown as Core

  const position = readMemberSource(core, ['a'], ['position']).get(
    'a'
  )?.position

  expect(position).toEqual([1, 2, 3])
  expect(Object.isFrozen(position)).toBe(false)
})

it('submits admitted movement intent without rereading authored targets or presentation values', () => {
  const write = vi.fn(() => ({ acceptedIds: ['a', 'b'], changed: true }))
  const read = vi.fn()
  const core = {
    runTransaction,
    updateElementProperties: write,
    readElementPropertyTargets: read
  } as unknown as Core
  const model = {
    rows: new Map(
      ['a', 'b'].map((id) => [
        id,
        {
          member: { ...defaultMember, position: [100, 200, 300] }
        }
      ])
    ),
    hierarchy: { isLocked: () => false }
  } as unknown as MemberGeometry
  const commands = createMemberCommands(core, model)

  const coordinateReads = vi.fn()
  const a = new Proxy({ x: 1, y: 2, z: 3 } as const, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^[xyz]$/.test(key)) {
        coordinateReads(key)
      }

      return Reflect.get(target, key, receiver)
    }
  })
  const b = { x: 4, y: 5, z: 6 } as const

  const updates = [
    { elementId: 'a', values: a },
    { elementId: 'b', values: b }
  ]

  commands.move(updates)
  expect(
    coordinateReads,
    'Core owns registered coordinate admission'
  ).not.toHaveBeenCalled()
  const [submitted] = write.mock.calls[0] as unknown as [{ values: unknown }[]]

  expect(submitted[0].values).toBe(a)
  expect(submitted[1].values).toBe(b)
  expect(submitted).toBe(updates)
  expect(Object.isFrozen(a) || Object.isFrozen(b)).toBe(false)
  expect(write).toHaveBeenCalledExactlyOnceWith([
    { elementId: 'a', values: { x: 1, y: 2, z: 3 } },
    { elementId: 'b', values: { x: 4, y: 5, z: 6 } }
  ])
  expect(read).not.toHaveBeenCalled()
  write.mockClear()
  write.mockImplementationOnce(() => {
    throw new Error('Schema admission rejected the batch')
  })
  expect(() =>
    commands.move([
      { elementId: 'a', values: { x: 2, y: 3, z: 4 } },
      { elementId: 'b', values: { x: Infinity, y: 0, z: 0 } }
    ])
  ).toThrow('Schema admission rejected the batch')
  expect(write).toHaveBeenCalledTimes(1)
  write.mockClear()
  model.hierarchy.isLocked = (id) => id === 'b'
  expect(() => commands.move(updates)).toThrow('locked')
  expect(write).not.toHaveBeenCalled()
  model.hierarchy.isLocked = () => false
  model.rows.delete('b')
  expect(() => commands.move(updates)).toThrow('no longer available')
  expect(write).not.toHaveBeenCalled()
  commands.move([])
  expect(write).not.toHaveBeenCalled()
})

it('inspector translation submits only position without accessing the graphic or metadata', () => {
  const write = vi.fn(() => ({ acceptedIds: ['a'] }))
  const core = {
    runTransaction,
    updateElementProperties: write
  } as unknown as Core
  const rows = new Map([['a', { member: defaultMember }]])
  const read = vi.spyOn(rows, 'get')
  const commands = createMemberCommands(core, {
    rows,
    hierarchy: { isLocked: () => false }
  } as unknown as MemberGeometry)
  const position = [4, 5, 6] as const

  commands.edit('a', { position })
  expect(read).not.toHaveBeenCalled()
  expect(write.mock.calls[0][0]).toEqual([
    { elementId: 'a', values: { x: 4, y: 5, z: 6 } }
  ])
  expect(write.mock.calls[0][0][0].values).not.toHaveProperty('position')
})

it('restores only returned presentation axes and writes the remaining release displacement once', () => {
  const preview = vi.fn()
  const move = vi.fn()
  const operation = modelingOperation(
    { updateLocalComputedData: preview } as unknown as Core,
    {} as MemberGeometry,
    { move } as never,
    vi.fn(),
    vi.fn(),
    ({ x, y }) => ({ origin: [x, y, 5], direction: [0, 0, -1] }) as never,
    vi.fn()
  )

  operation.commitGesture(
    {
      start: [0, 0, 0],
      latest: [4, 3, 0],
      normal: [0, 0, 1],
      offset: 0,
      signs: [1, 1, 1],
      fixed: [],
      targets: [{ elementId: 'a', authored: [2, 3, 4], presented: [8, 9, 10] }]
    },
    { x: 0, y: 5 }
  )
  expect(preview.mock.calls).toEqual([[[{ elementId: 'a', values: { x: 8 } }]]])
  expect(move.mock.calls).toEqual([[[{ elementId: 'a', values: { y: 8 } }]]])
})

it('keeps creation resize local through repeated pointer samples and authors one final member change', () => {
  const preview = vi.fn()
  const edit = vi.fn()
  const operation = modelingOperation(
    {
      configureSharedDeliverySequence: vi.fn(),
      updateLocalComputedData: preview
    } as unknown as Core,
    {
      preparation: {
        prepare: () => ({ shape: { positions: [0, 0, 0, 1, 1, 1] } })
      }
    } as unknown as MemberGeometry,
    {
      add: () => ['created'],

      edit
    } as never,
    () => ({
      tool: 'create-box',
      target: [0, 0, 0],
      cameraPosition: [0, 0, 5],
      ids: []
    }),
    vi.fn(),
    ({ x, y }) => ({ origin: [x, y, 5], direction: [0, 0, -1] }) as never,
    vi.fn()
  )
  const g = operation.beginGesture({ x: 0, y: 0 }, null)

  if (!g) {
    throw new Error('Missing gesture')
  }

  for (let x = 1; x <= 10; x++) {
    operation.updateGesture(g, { x, y: 3 })
  }

  expect(edit).not.toHaveBeenCalled()
  expect(preview).toHaveBeenCalledTimes(10)
  operation.commitGesture(g)
  expect(edit).toHaveBeenCalledOnce()
  const values = preview.mock.calls.at(-1)?.[0][0].values

  expect(edit.mock.calls[0][1].scale).toEqual(values.scale)
  expect(edit.mock.calls[0][0]).toBe('created')
})

it('reuses absolute coordinate fields between samples until the active plane changes', () => {
  const preview = vi.fn()
  const operation = modelingOperation(
    { updateLocalComputedData: preview } as unknown as Core,
    {} as MemberGeometry,
    {} as never,
    vi.fn(),
    vi.fn(),
    ({ x, y }) => ({ origin: [x, y, 5], direction: [0, 0, -1] }) as never,
    vi.fn()
  )
  const g: Parameters<typeof operation.updateGesture>[0] = {
    start: [0, 0, 0],
    latest: [0, 0, 0],
    normal: [0, 0, 1],
    offset: 0,
    signs: [1, 1, 1],
    fixed: [],
    targets: ['a', 'b'].map((elementId, i) => ({
      elementId,
      authored: [i, 3, 4],
      presented: [8, 9, 10]
    }))
  }

  operation.updateGesture(g, { x: 3, y: 4 })
  const [first] = preview.mock.calls[0]

  expect(first).toMatchObject({
    elementIds: ['a', 'b'],
    fields: [{ key: 'x' }, { key: 'y' }]
  })
  expect([...first.fields[0].values]).toEqual([3, 4])
  operation.updateGesture(g, { x: 0, y: 7 })
  expect(preview.mock.calls[1][0]).toBe(first)
  expect([...first.fields[0].values]).toEqual([8, 8])
  expect([...first.fields[1].values]).toEqual([10, 10])
  operation.updateGesture(g, { x: 0, y: 9 })
  expect(preview.mock.calls[2][0]).toEqual(
    ['a', 'b'].map((elementId) => ({ elementId, values: { y: 12 } }))
  )
})

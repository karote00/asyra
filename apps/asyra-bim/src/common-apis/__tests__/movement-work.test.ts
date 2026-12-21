import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import type { MemberGeometry } from '../../render-layers/member-geometry.js'
import { defaultMember, MemberKeys } from '../../domain/member.js'
import { createMemberCommands } from '../members.js'
import { modelingOperation } from '../modeling-gesture.js'
import { movementOrigins } from '../member-movement.js'
import {
  MemberPropertyOwners,
  coordinateKeys
} from '../../domain/member-properties.js'
import { readMemberSource } from '../member-source.js'

it('borrows the selected IDs and ordered position values without resolving presentation fields', () => {
  const ids = ['b', 'a']
  const samples = [
    [1, 4],
    [2, 5],
    [3, 6]
  ].map((axis) => Float64Array.from(axis))
  const read = vi.fn(() => samples)
  const core = {
    readElementPropertyValues: read,
    readElementPropertyTargets: vi.fn(),
    getElementComputedReader: vi.fn()
  } as unknown as Core
  const model = {
    rows: {
      has: () => true,

      get: vi.fn()
    },
    hierarchy: { isLocked: () => false }
  } as unknown as MemberGeometry
  const targets = movementOrigins(core, model, ids)

  expect(read).toHaveBeenCalledExactlyOnceWith(
    ids,
    MemberPropertyOwners.position.slot,
    coordinateKeys
  )
  expect(core.readElementPropertyTargets).not.toHaveBeenCalled()
  expect(core.getElementComputedReader).not.toHaveBeenCalled()
  expect(model.rows.get).not.toHaveBeenCalled()
  expect(targets.elementIds).toBe(ids)
  expect(targets.authored).toBe(samples)
})

it('rejects locked, unavailable and invalid member roots before preview', () => {
  const read = vi.fn(() => {
    throw Error('Missing movement position')
  })
  const core = { readElementPropertyValues: read } as unknown as Core
  let locked = true
  const rows = new Map<string, unknown>()
  const model = {
    rows,
    hierarchy: { isLocked: () => locked }
  } as unknown as MemberGeometry

  const begin = () => movementOrigins(core, model, ['a'])

  expect(begin).toThrow(/locked/)
  locked = false
  expect(begin).toThrow(/available/)
  expect(read).not.toHaveBeenCalled()
  rows.set('a', defaultMember)
  expect(begin).toThrow(/position/)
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
  const core = { updateElementProperties: write } as unknown as Core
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
      origins: {
        elementIds: ['a'],
        authored: [2, 3, 4].map((v) => Float64Array.of(v))
      }
    },
    { x: 0, y: 5 }
  )
  expect(preview).toHaveBeenCalledExactlyOnceWith({
    elementIds: ['a'],
    fields: [
      { key: 'x', values: Float64Array.of(2) },
      { key: 'y', values: Float64Array.of(8) }
    ]
  })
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
    origins: {
      elementIds: ['a', 'b'],
      authored: [
        Float64Array.of(0, 1),
        Float64Array.of(3, 3),
        Float64Array.of(4, 4)
      ]
    }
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
  expect([...first.fields[0].values]).toEqual([0, 1])
  expect([...first.fields[1].values]).toEqual([10, 10])
  operation.updateGesture(g, { x: 0, y: 9 })
  expect(preview.mock.calls[2][0]).toEqual({
    elementIds: ['a', 'b'],
    fields: [{ key: 'y', values: Float64Array.of(12, 12) }]
  })
  const last = preview.mock.calls[2][0]

  operation.cancelGesture(g)
  expect(preview.mock.calls[3][0]).toBe(last)
  expect(last.fields).toEqual([{ key: 'y', values: Float64Array.of(3, 3) }])
  expect(g.edits?.size).toBe(0)
  expect(g.origins?.authored.map((a) => Array.from(a))).toEqual([
    [0, 1],
    [3, 3],
    [4, 4]
  ])
})

it('does not sample position or recreate a Computed view on a member press', () => {
  const origins = vi.fn(() => [1, 2, 3].map((x) => Float64Array.of(x)))
  const computed = vi.fn(() => ({
    type: MemberKeys.component,

    get: () => 1
  }))
  const preview = vi.fn()
  const operation = modelingOperation(
    {
      readElementPropertyValues: origins,
      getElementComputedReader: computed,
      updateLocalComputedData: preview
    } as unknown as Core,
    {
      rows: new Map([['a', { member: defaultMember }]]),
      hierarchy: { isLocked: () => false }
    } as unknown as MemberGeometry,
    {} as never,
    () => ({
      tool: 'select',
      target: [0, 0, 0],
      cameraPosition: [0, 0, 5],
      ids: ['a']
    }),
    vi.fn(),
    ({ x, y }) => ({ origin: [x, y, 5], direction: [0, 0, -1] }) as never,
    vi.fn()
  )
  const g = operation.beginGesture({ x: 0, y: 0 }, 'a', [0, 0, 0])

  if (!g) {
    throw Error('Expected member admission')
  }

  expect(origins).not.toHaveBeenCalled()
  operation.updateGesture(g, { x: 0, y: 0 })
  expect(origins).not.toHaveBeenCalled()
  operation.updateGesture(g, { x: 3, y: 0 })
  operation.updateGesture(g, { x: 4, y: 0 })
  expect(origins).toHaveBeenCalledOnce()
  expect(computed).not.toHaveBeenCalled()
  expect(preview).toHaveBeenCalledTimes(2)
})

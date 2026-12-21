import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import type { MemberGeometry } from '../../render-layers/member-geometry.js'
import { defaultMember, MemberKeys } from '../../domain/member.js'
import { createMemberCommands } from '../members.js'
import { modelingOperation } from '../modeling-gesture.js'
import { movementTargets } from '../member-movement.js'
import {
  MemberPropertyOwners,
  coordinateKeys
} from '../../domain/member-properties.js'
import { readMemberSource } from '../member-source.js'

it('reads only the ordered numeric roots once at gesture admission and preserves presentation overrides', () => {
  const read = vi.fn(() =>
    [
      [1, 4],
      [2, 5],
      [3, 6]
    ].map((axis) => Float64Array.from(axis))
  )
  const inspect = vi.fn(() => [])
  const fields = {
    a: vi.fn((key: string) => ({ x: 4, y: 5, z: 6 })[key as 'x' | 'y' | 'z']),
    b: vi.fn((key: string) => ({ x: 1, y: 90, z: 3 })[key as 'x' | 'y' | 'z'])
  }
  const resolve = vi.fn((id: 'a' | 'b') => ({
    type: MemberKeys.component,
    get: fields[id]
  }))
  const core = {
    getElementComputedReader: resolve,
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
  expect(get).not.toHaveBeenCalled()
  expect(resolve.mock.calls.flat()).toEqual(['b', 'a'])
  expect(fields.a.mock.calls.flat()).toEqual([...coordinateKeys])
  expect(fields.b.mock.calls.flat()).toEqual([...coordinateKeys])
  get.mockRestore()
  check.mockRestore()
  expect(targets.elementIds).toEqual(['b', 'a'])
  const original = read.mock.results[0].value

  expect(targets.authored).toBe(original)
  expect(targets.authored.map((a) => Array.from(a))).toEqual([
    [1, 4],
    [2, 5],
    [3, 6]
  ])
  expect(targets.presented.map((a) => Array.from(a))).toEqual([
    [1, 4],
    [90, 5],
    [3, 6]
  ])
  expect(targets.presented[0]).toBe(original[0])
  expect(targets.presented[2]).toBe(original[2])
  expect(targets.presented[1]).not.toBe(original[1])
})

it('rejects missing, locked or invalid presented members before a gesture can preview', () => {
  const read = vi.fn(() => [1, 2, 3].map((v) => Float64Array.of(v)))
  const get = vi.fn(() => Infinity)
  const resolve = vi.fn<() => { type: string; get: typeof get } | undefined>(
    () => undefined
  )
  const core = {
    readElementPropertyValues: read,
    getElementComputedReader: resolve
  } as unknown as Core
  let locked = true
  const model = {
    rows: new Map([['a', { member: defaultMember }]]),
    hierarchy: { isLocked: () => locked }
  } as unknown as MemberGeometry

  const begin = () => movementTargets(core, model, ['a'])

  expect(begin).toThrow(/locked/)
  expect(resolve).not.toHaveBeenCalled()
  locked = false
  expect(begin).toThrow(/available/)
  resolve.mockReturnValueOnce({ type: MemberKeys.group, get })
  expect(begin).toThrow(/available/)
  expect(get).not.toHaveBeenCalled()
  resolve.mockReturnValueOnce({ type: MemberKeys.component, get })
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
      targets: {
        elementIds: ['a'],
        authored: [2, 3, 4].map((v) => Float64Array.of(v)),
        presented: [8, 9, 10].map((v) => Float64Array.of(v))
      }
    },
    { x: 0, y: 5 }
  )
  expect(preview).toHaveBeenCalledExactlyOnceWith({
    elementIds: ['a'],
    fields: [
      { key: 'x', values: Float64Array.of(8) },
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
    targets: {
      elementIds: ['a', 'b'],
      authored: [
        Float64Array.of(0, 1),
        Float64Array.of(3, 3),
        Float64Array.of(4, 4)
      ],
      presented: [8, 9, 10].map((v) => Float64Array.of(v, v))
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
  expect([...first.fields[0].values]).toEqual([8, 8])
  expect([...first.fields[1].values]).toEqual([10, 10])
  operation.updateGesture(g, { x: 0, y: 9 })
  expect(preview.mock.calls[2][0]).toEqual({
    elementIds: ['a', 'b'],
    fields: [{ key: 'y', values: Float64Array.of(12, 12) }]
  })
  const last = preview.mock.calls[2][0]

  operation.cancelGesture(g)
  expect(preview.mock.calls[3][0]).toBe(last)
  expect(last.fields).toEqual([{ key: 'y', values: Float64Array.of(9, 9) }])
  expect(g.edits?.size).toBe(0)
  expect(g.targets?.authored.map((a) => Array.from(a))).toEqual([
    [0, 1],
    [3, 3],
    [4, 4]
  ])
})

import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import type { MemberGeometry } from '../../render-layers/member-geometry.js'
import { defaultMember } from '../../domain/member.js'
import { createMemberCommands } from '../members.js'
import { readMemberSource } from '../member-source.js'

it('uses the canonical owner result as the authored gesture baseline without readmission', () => {
  const position = [1, 2, 3]
  const core = {
    readElementPropertyTargets: () => [{ effective: { position } }]
  } as unknown as Core

  expect(readMemberSource(core, ['a'], ['position']).get('a')?.position).toBe(
    position
  )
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
  const a = new Proxy([1, 2, 3] as const, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^[0-2]$/.test(key)) {
        coordinateReads(key)
      }

      return Reflect.get(target, key, receiver)
    }
  })
  const b = [4, 5, 6] as const

  const updates = [
    { elementId: 'a', values: { position: a } },
    { elementId: 'b', values: { position: b } }
  ]

  commands.move(updates)
  expect(
    coordinateReads,
    'Core owns registered coordinate admission'
  ).not.toHaveBeenCalled()
  const [submitted] = write.mock.calls[0] as unknown as [
    { values: { position: unknown } }[]
  ]

  expect(submitted[0].values.position).toBe(a)
  expect(submitted[1].values.position).toBe(b)
  expect(submitted).toBe(updates)
  expect(Object.isFrozen(a) || Object.isFrozen(b)).toBe(false)
  expect(write).toHaveBeenCalledExactlyOnceWith(
    [
      { elementId: 'a', values: { position: [1, 2, 3] } },
      { elementId: 'b', values: { position: [4, 5, 6] } }
    ],
    {
      sharedDelivery: 'immediate',
      history: { mode: 'replace-latest', key: 'model.move:positions' }
    }
  )
  expect(read).not.toHaveBeenCalled()
  write.mockClear()
  write.mockImplementationOnce(() => {
    throw new Error('Schema admission rejected the batch')
  })
  expect(() =>
    commands.move([
      { elementId: 'a', values: { position: [2, 3, 4] } },
      { elementId: 'b', values: { position: [Infinity, 0, 0] } }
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
    { elementId: 'a', values: { position } }
  ])
  expect(write.mock.calls[0][0][0].values.position).toBe(position)
})

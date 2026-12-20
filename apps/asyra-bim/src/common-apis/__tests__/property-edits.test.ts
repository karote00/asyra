import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import type { MemberGeometry } from '../../render-layers/member-geometry.js'
import { defaultMember, type Member } from '../../domain/member.js'
import { MemberPropertyOwners } from '../../domain/member-properties.js'
import { createResize, objectResizeFrame } from '../../domain/resize.js'
import { rotationFromDegrees } from '../../domain/rotation.js'
import { GeometryPreparation } from '../../geometry/prepare.js'
import { createPropertyCommands } from '../property-edits.js'

it('sends only the edited Fill field without reading or replacing the other field', () => {
  const readElementPropertyTargets = vi.fn()
  const editMany = vi.fn()
  const api = createPropertyCommands(
    { readElementPropertyTargets } as unknown as Core,
    { rows: new Map([['a', {}]]) } as unknown as MemberGeometry,
    { editMany }
  )

  api.editField(['a'], { property: 'fill', key: 'opacity' }, '42')
  api.editField(['a'], { property: 'fill', key: 'color' }, 'abcdef')
  expect(readElementPropertyTargets).not.toHaveBeenCalled()
  expect(editMany.mock.calls).toEqual([
    [[{ id: 'a', values: { fillOpacity: 0.42 } }]],
    [[{ id: 'a', values: { fillColor: '#abcdef' } }]]
  ])
})

it.each([0, 1, 2])(
  'an extent edit preserves the rotated fixed corner on axis %i',
  (axis) => {
    const member: Member = {
      ...defaultMember,
      position: [4, 5, 6],
      rotation: rotationFromDegrees([20, 35, 15]),
      scale: [2, 3, 4]
    }
    const read = vi.fn((targets: { propertyName: string }[]) =>
      targets.map((target) => {
        const field = Object.entries(MemberPropertyOwners).find(
          ([, owner]) => owner.slot === target.propertyName
        )?.[0] as keyof Member

        return {
          effective:
            field === 'position'
              ? { x: 4, y: 5, z: 6 }
              : { [field]: member[field] }
        }
      })
    )
    const preparation = new GeometryPreparation()
    const commands = { editMany: vi.fn() }
    const apis = createPropertyCommands(
      { readElementPropertyTargets: read } as unknown as Core,
      {
        rows: new Map([['a', { member }]]),
        preparation
      } as unknown as MemberGeometry,
      commands
    )
    const frame = objectResizeFrame(member)
    const source = createResize(
      member,
      preparation.prepare(member).shape,
      member.position,
      frame
    )

    const corner = (member: Member) => {
      const current = createResize(
        member,
        preparation.prepare(member).shape,
        member.position,
        frame
      )

      return member.position.map(
        (v, i) =>
          v +
          frame.reduce(
            (sum, direction, j) => sum + direction[i] * current.min[j],
            0
          )
      )
    }

    const before = corner(member)

    apis.editField(
      ['a'],
      { property: 'scale', axis },
      String(source.size[axis] * 2)
    )
    expect(read).toHaveBeenCalledTimes(1)
    const values = commands.editMany.mock.calls[0][0][0]
      .values as Partial<Member>

    expect(Object.keys(values).sort()).toEqual(['position', 'scale'])
    const after = { ...member, ...values }

    corner(after).forEach((v, i) => expect(v).toBeCloseTo(before[i], 10))
    expect(after.scale[axis]).toBeCloseTo(member.scale[axis] * 2, 10)
    expect(after.geometry).toBe(member.geometry)
    expect(after.rotation).toBe(member.rotation)
    preparation.dispose()
  }
)

it('submits only the edited coordinate without reading the other two', () => {
  const readElementPropertyTargets = vi.fn()
  const editMany = vi.fn()
  const apis = createPropertyCommands(
    { readElementPropertyTargets } as unknown as Core,
    { hierarchy: { rows: new Map() } } as unknown as MemberGeometry,
    { editMany }
  )

  apis.editField(['a', 'b'], { property: 'position', axis: 2 }, '4.125')
  expect(readElementPropertyTargets).not.toHaveBeenCalled()
  expect(editMany).toHaveBeenCalledExactlyOnceWith([
    { id: 'a', values: { z: 4.125 } },
    { id: 'b', values: { z: 4.125 } }
  ])
})

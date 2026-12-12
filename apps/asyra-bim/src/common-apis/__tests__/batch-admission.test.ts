import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import type { MemberGeometry } from '../../render-layers/member-geometry.js'
import { defaultMember } from '../../domain/member.js'
import { createMemberCommands } from '../members.js'

it('admits the combined triangle delta before any canonical batch write', () => {
  const write = vi.fn()
  const core = {
    readElementPropertyTargets: (targets: unknown[]) =>
      targets.map(() => ({ effective: { geometry: defaultMember.geometry } })),

    updateElementProperties: write,
    applyElementDataChanges: write
  } as unknown as Core
  const model = {
    rows: new Map(
      ['a', 'b'].map((id) => [
        id,
        { member: defaultMember, shape: { indices: { length: 2999997 } } }
      ])
    ),
    triangleCount: 1999998,
    hierarchy: { isLocked: () => false },
    preparation: {
      prepare: vi.fn(() => ({ shape: { indices: { length: 3000003 } } }))
    }
  } as unknown as MemberGeometry
  const commands = createMemberCommands(core, model)

  expect(() =>
    commands.editMany(
      ['a', 'b'].map((id) => ({
        id,
        values: {
          geometry: {
            kind: 'prism',
            width: 2,
            depth: 2,
            height: 2,
            topWidth: 2,
            topDepth: 2
          }
        }
      }))
    )
  ).toThrow()
  expect(model.preparation.prepare).toHaveBeenCalledTimes(2)
  expect(write).not.toHaveBeenCalled()
})

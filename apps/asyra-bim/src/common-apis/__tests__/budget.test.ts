import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import { MemberGeometry } from '../../render-layers/member-geometry.js'
import { createMemberCommands } from '../members.js'
import { ModelLimits } from '../../geometry/prepare.js'
import { defaultMember } from '../../domain/member.js'

it('rejects member count before geometry work or canonical mutation', () => {
  const core = {} as Core,
    model = new MemberGeometry(core)

  model.preparation.prepare = vi.fn(() => ({
    member: defaultMember,
    geometryKey: 'test',
    shape: { kind: 'triangles', positions: [], normals: [], indices: [] }
  }))
  const commands = createMemberCommands(core, model)

  expect(() =>
    commands.add(
      Array.from({ length: ModelLimits.members + 1 }, () => defaultMember)
    )
  ).toThrow(String(ModelLimits.members))
  expect(model.preparation.prepare).not.toHaveBeenCalled()
})

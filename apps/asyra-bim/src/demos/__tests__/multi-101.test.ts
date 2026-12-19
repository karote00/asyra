import { expect, it } from 'vitest'
import { multi101Document } from '../document.js'
import { taipei101 } from '../taipei.js'
import { GeometryPreparation, ModelLimits } from '../../geometry/prepare.js'
import { admitDocument } from '../../persistence/document.js'
import type { MemberGeometry } from '../../render-layers/member-geometry.js'

it('loads five separately editable towers with the original hierarchy and shared geometry work', () => {
  const source = taipei101()
  const serialized = multi101Document()
  const preparation = new GeometryPreparation()
  const { core, prepared } = admitDocument(serialized, {
    preparation
  } as MemberGeometry)
  const { elements, workspace } = core.sceneTree
  const roots = (elements[workspace] as unknown as { children: string[] })
    .children

  expect(roots).toHaveLength(5)
  expect(new Set(roots.map((id) => elements[id].name)).size).toBe(5)
  expect(prepared.size).toBe(source.length * 5)
  expect(prepared.size).toBeGreaterThan(40000)
  expect(prepared.size).toBeLessThanOrEqual(ModelLimits.members)
  const rows = [...prepared.values()]
  const first = rows[0]

  expect(
    new Set(roots.map((_, i) => rows[i * source.length].member.position[0]))
      .size
  ).toBe(5)
  for (let i = 1; i < 5; i++) {
    expect(rows[i * source.length].shape).toBe(first.shape)
  }

  expect(serialized.length).toBeLessThan(ModelLimits.documentCharacters)
})

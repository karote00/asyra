import { expect, it } from 'vitest'
import { landmarkDocument } from '../document.js'
import { admitDocument } from '../../persistence/document.js'
import { defaultMember, MemberKeys } from '../../domain/member.js'
import { GeometryPreparation } from '../../geometry/prepare.js'
import type { MemberGeometry } from '../../render-layers/member-geometry.js'

it('builds a detached loadable document with exact nested memberships and member data', () => {
  const members = [
    { ...defaultMember, name: 'Tier 1 - envelope', role: 'envelope' },
    {
      ...defaultMember,
      name: 'Tier 1 - edge 1 level 2 transom 1',
      role: 'transom'
    }
  ]
  const serialized = landmarkDocument(members, 'taipei')
  const result = admitDocument(serialized, {
    preparation: new GeometryPreparation()
  } as MemberGeometry)

  expect([...result.prepared.values()].map((row) => row.member)).toEqual(
    members
  )
  const { elements, workspace } = result.core.sceneTree

  expect(elements[workspace]).not.toHaveProperty('props')
  for (const element of Object.values(elements)) {
    if (element.id === workspace) {
      continue
    }

    const parent = elements[element.parentId] as unknown as {
      children: string[]
    }

    expect(parent.children).toContain(element.id)
  }

  expect(
    Object.values(elements)
      .filter((element) => element.type === MemberKeys.group)
      .map((element) => element.name)
  ).toContain('Level 2 within section')
})

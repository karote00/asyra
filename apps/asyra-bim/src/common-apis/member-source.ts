import type { Core } from '@asyra/core'
import {
  admitMember,
  memberPropertyFields,
  type Member,
  type MemberPropertyField
} from '../domain/member.js'
import {
  MemberPropertyOwners,
  positionTuple
} from '../domain/member-properties.js'

/** Read only requested authored owners. Computed presentation is never a write baseline. */
export function readMemberSource<K extends MemberPropertyField>(
  core: Core,
  ids: readonly string[],
  fields: readonly K[]
): Map<string, Pick<Member, K>> {
  const requests = ids.flatMap((elementId) =>
    fields.map((field) => ({ elementId, field }))
  )
  const targets = core.readElementPropertyTargets(
    requests.map(({ elementId, field }) => ({
      elementId,
      propertyName: MemberPropertyOwners[field].slot,
      path: []
    }))
  )
  const result = new Map<string, Pick<Member, K>>()

  targets.forEach((target, index) => {
    const { elementId, field } = requests[index]
    const values = result.get(elementId) ?? ({} as Pick<Member, K>)

    Object.assign(values, {
      [field]:
        field === 'position'
          ? positionTuple(target.effective)
          : target.effective[field]
    })
    result.set(elementId, values)
  })

  return result
}

/** Full authored reads are reserved for explicit clone/inspector intents. */
export function readAuthoredMembers(
  core: Core,
  ids: readonly string[]
): Map<string, Member> {
  return new Map(
    [...readMemberSource(core, ids, memberPropertyFields)].map(
      ([id, values]) => [
        id,
        admitMember({ ...values, name: core.getElementMetadata(id)?.name })
      ]
    )
  )
}

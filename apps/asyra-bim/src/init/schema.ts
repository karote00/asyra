import type { Core } from '@asyra/core'
import type { PropertySchema } from '@asyra/utils'
import {
  MemberKeys,
  memberPropertyFields,
  memberPropertyAdmission,
  isMemberCoordinate,
  defaultMember,
  type MemberPropertyField
} from '../domain/member.js'
import {
  MemberPropertyOwners,
  coordinateKeys,
  ownerValues
} from '../domain/member-properties.js'

export const memberPropertySchemas = Object.fromEntries(
  memberPropertyFields.map((key) => [
    key,
    {
      type: MemberPropertyOwners[key].type,
      fields:
        key === 'position'
          ? coordinateKeys.map((axis, i) => ({
              key: axis,
              kind: 'number',
              defaultValue: defaultMember.position[i],
              validate: isMemberCoordinate
            }))
          : [
              {
                key,
                kind: MemberPropertyOwners[key].kind,
                defaultValue: defaultMember[key],

                validate(value: unknown) {
                  try {
                    memberPropertyAdmission[key](value)

                    return true
                  } catch {
                    return false
                  }
                }
              }
            ]
    }
  ])
) as Record<MemberPropertyField, PropertySchema>

export function registerMemberSchema(core: Core): void {
  core.defineComponent({
    type: MemberKeys.group,
    idPrefix: MemberKeys.group,
    namePrefix: 'Group',
    isContainer: true,
    properties: []
  })
  for (const key of memberPropertyFields) {
    const keys = memberPropertySchemas[key].fields.map((field) => field.key)

    core.definePropertyComponent({
      type: MemberPropertyOwners[key].type,
      defaults: ownerValues(key, defaultMember[key]),
      persistKeys: keys,
      valueKeys: keys
    })
  }

  core.defineComponent({
    type: MemberKeys.component,
    idPrefix: MemberKeys.component,
    namePrefix: 'Member',
    properties: memberPropertyFields.map((key) => ({
      name: MemberPropertyOwners[key].slot,
      type: MemberPropertyOwners[key].type,
      alias: memberPropertySchemas[key].fields.map((field) => field.key),
      schema: memberPropertySchemas[key]
    }))
  })
}

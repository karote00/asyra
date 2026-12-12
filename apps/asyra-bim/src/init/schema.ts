import type { Core } from '@asyra/core'
import type { PropertySchema } from '@asyra/utils'
import {
  MemberKeys,
  memberPropertyFields,
  memberPropertyAdmission,
  assertPosition,
  defaultMember,
  type MemberPropertyField
} from '../domain/member.js'
import { MemberPropertyOwners } from '../domain/member-properties.js'

export const memberPropertySchemas = Object.fromEntries(
  memberPropertyFields.map((key) => [
    key,
    {
      type: MemberPropertyOwners[key].type,
      fields: [
        {
          key,
          kind: MemberPropertyOwners[key].kind,
          defaultValue: defaultMember[key],

          validate(value: unknown) {
            try {
              if (key === 'position') {
                assertPosition(value)
              } else {
                memberPropertyAdmission[key](value)
              }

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
    core.definePropertyComponent({
      type: MemberPropertyOwners[key].type,
      defaults: { [key]: defaultMember[key] },
      persistKeys: [key],
      valueKeys: [key]
    })
  }

  core.defineComponent({
    type: MemberKeys.component,
    idPrefix: MemberKeys.component,
    namePrefix: 'Member',
    properties: memberPropertyFields.map((key) => ({
      name: MemberPropertyOwners[key].slot,
      type: MemberPropertyOwners[key].type,
      alias: [key],
      schema: memberPropertySchemas[key]
    }))
  })
}

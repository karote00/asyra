import type { Core } from '@asyra/core'
import type { PropertySchema } from '@asyra/utils'
import {
  MemberKeys,
  memberPropertyFields,
  memberPropertyAdmission,
  defaultMember
} from '../domain/member.js'

const { name: _name, ...defaults } = defaultMember
export const memberSchema: PropertySchema = {
  type: MemberKeys.property,
  fields: memberPropertyFields.map((key) => ({
    key,
    kind: (
      {
        role: 'string',
        geometry: 'object',
        position: 'array',
        rotation: 'array',
        fill: 'object',
        deformation: 'array'
      } as const
    )[key],
    defaultValue: defaults[key],

    validate(value: unknown) {
      try {
        memberPropertyAdmission[key](value)

        return true
      } catch {
        return false
      }
    }
  }))
}

export function registerMemberSchema(core: Core): void {
  core.defineComponent({
    type: MemberKeys.group,
    idPrefix: MemberKeys.group,
    namePrefix: 'Group',
    isContainer: true,
    properties: []
  })
  core.definePropertyComponent({
    type: MemberKeys.property,
    defaults,
    persistKeys: [...memberPropertyFields],
    valueKeys: [...memberPropertyFields]
  })
  core.defineComponent({
    type: MemberKeys.component,
    idPrefix: MemberKeys.component,
    namePrefix: 'Member',
    properties: [
      {
        name: MemberKeys.slot,
        type: MemberKeys.property,
        alias: [...memberPropertyFields],
        schema: memberSchema
      }
    ]
  })
}

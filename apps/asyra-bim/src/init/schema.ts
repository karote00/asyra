import type { Core } from '@asyra/core'
import type { PropertySchema } from '@asyra/utils'
import { MemberKeys, admitMemberData, defaultMember } from '../domain/member.js'

const { name: _name, ...initialData } = defaultMember

export const memberSchema: PropertySchema = {
  type: MemberKeys.property,
  fields: [
    {
      key: 'data',
      kind: 'object',
      defaultValue: admitMemberData(initialData),

      validate(value) {
        try {
          admitMemberData(value)

          return true
        } catch {
          return false
        }
      }
    }
  ]
}

/** Register through the public Core facade before loading any document. */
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
    defaults: { data: admitMemberData(initialData) },
    persistKeys: ['data'],
    valueKeys: ['data']
  })
  core.defineComponent({
    type: MemberKeys.component,
    idPrefix: MemberKeys.component,
    namePrefix: 'Member',
    properties: [
      {
        name: MemberKeys.slot,
        type: MemberKeys.property,
        alias: ['data'],
        schema: memberSchema
      }
    ]
  })
}

import type { Core } from '@asyra/core'
import {
  MemberKeys,
  memberPropertyFields,
  defaultMember
} from '../domain/member.js'
import {
  MemberPropertyOwners,
  ownerValues
} from '../domain/member-properties.js'
import { memberPropertySchemas } from '../domain/member-property-schema.js'

export { memberPropertySchemas }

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

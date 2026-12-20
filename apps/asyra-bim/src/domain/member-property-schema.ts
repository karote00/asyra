import { isFillColor, isFillOpacity } from './fill.js'
import type { PropertySchema } from '@asyra/utils'
import {
  memberPropertyFields,
  memberPropertyAdmission,
  isMemberCoordinate,
  defaultMember,
  type MemberPropertyField
} from './member.js'
import { MemberPropertyOwners, coordinateKeys } from './member-properties.js'

function ownerSchema(key: MemberPropertyField): PropertySchema {
  const type = MemberPropertyOwners[key].type

  if (key === 'position') {
    return {
      type,
      fields: coordinateKeys.map((axis, i) => ({
        key: axis,
        kind: 'number',
        defaultValue: defaultMember.position[i],
        validate: isMemberCoordinate
      }))
    }
  }

  if (key === 'fill') {
    return {
      type,
      fields: [
        {
          key: 'fillColor',
          kind: 'string',
          defaultValue: defaultMember.fill.color,
          validate: isFillColor
        },
        {
          key: 'fillOpacity',
          kind: 'number',
          defaultValue: defaultMember.fill.opacity,
          validate: isFillOpacity
        }
      ]
    }
  }

  return {
    type,
    fields: [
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
}

export const memberPropertySchemas = Object.fromEntries(
  memberPropertyFields.map((key) => [key, ownerSchema(key)])
) as Record<MemberPropertyField, PropertySchema>

import type { InspectorNodeField, WorkspaceNode } from '../common.js'

type ScalarFields = NonNullable<WorkspaceNode['fields']>
type FieldKeys<Fields, Value> = {
  [Key in keyof Fields]: Fields[Key] extends Value ? Key : never
}[keyof Fields] &
  string

function fieldBuilder<
  Value extends string | boolean | number,
  Kind extends InspectorNodeField['kind']
>(sample: Value, kind: Kind) {
  return function <Fields extends ScalarFields>(
    extension: { id: string; node: { fields: Fields } },
    field: FieldKeys<NoInfer<Fields>, Value>,
    { label }: { label: string }
  ): InspectorNodeField<Kind> {
    if (
      !Object.hasOwn(extension.node.fields, field) ||
      typeof extension.node.fields[field] !== typeof sample ||
      !label?.trim()
    ) {
      throw new TypeError(
        'Expected a declared ' + typeof sample + ' field and label'
      )
    }

    return Object.freeze({
      kind,
      id: extension.id + '.' + field,
      nodeId: extension.id,
      field,
      label
    })
  }
}

export const numberField = fieldBuilder<number, 'node-number'>(0, 'node-number')
export const textField = fieldBuilder<string, 'node-text'>('', 'node-text')
export const booleanField = fieldBuilder<boolean, 'node-boolean'>(
  false,
  'node-boolean'
)

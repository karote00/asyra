import lodash from 'lodash'
import { expect } from 'vitest'

const { isEqual } = lodash

// A complete result union need not preserve wrapper nesting or branch indices.
// Alternatives must match exactly; unregistered branches are not additional capabilities.
const unionAlternatives = (schema: unknown): unknown[] => {
  if (schema && typeof schema === 'object' && !Array.isArray(schema)) {
    // Flatten only a pure union. Sibling constraints remain attached; this
    // independent comparator does not call a production schema transform.
    const value = schema as Record<string, unknown>

    if (Object.keys(value).length === 1 && Array.isArray(value.anyOf)) {
      return value.anyOf.flatMap(unionAlternatives)
    }

    return [value]
  }

  return [schema]
}

// Recurse through schema positions only. Literal data may itself contain schema-like keys.
const schemaMapKeys = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas'
])
const schemaChildKeys = new Set([
  'items',
  'additionalProperties',
  'propertyNames',
  'not',
  'if',
  'then',
  'else'
])
const schemaArrayKeys = new Set(['anyOf', 'oneOf', 'allOf', 'prefixItems'])

const schemaEntry = (
  key: string,
  value: unknown,
  visit: (value: unknown) => unknown
): unknown => {
  if (schemaMapKeys.has(key) && schemaRecord(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, child]) => [name, visit(child)])
    )
  }

  if (schemaChildKeys.has(key)) {
    return visit(value)
  }

  if (schemaArrayKeys.has(key) && Array.isArray(value)) {
    return value.map(visit)
  }

  return value
}

// Compare schema meaning, not compression-local definition names or locations.
export const resolvedSchema = (
  schema: unknown,
  root: unknown = schema,
  references: readonly unknown[] = []
): unknown => {
  if (Array.isArray(schema)) {
    return schema.map((entry) => resolvedSchema(entry, root, references))
  }

  if (!schema || typeof schema !== 'object') {
    return schema
  }

  const value = schema as Record<string, unknown>
  const { $ref, $defs: _definitions, examples: _examples, ...rest } = value

  if (typeof $ref === 'string') {
    let target = root as Record<string, unknown>

    for (const token of $ref === '#' ? [] : $ref.slice(2).split('/')) {
      target = target[token.replace(/~1/g, '/').replace(/~0/g, '~')] as Record<
        string,
        unknown
      >
    }

    expect(target, $ref).toBeDefined()
    if (references.includes(target)) {
      return { recursive: references.indexOf(target) }
    }

    const resolved = resolvedSchema(target, root, [...references, target])

    return Object.keys(rest).length
      ? { allOf: [resolved, resolvedSchema(rest, root, references)] }
      : resolved
  }

  const resolved = Object.fromEntries(
    Object.entries(rest).map(([key, entry]) => [
      key,
      key === 'required' && Array.isArray(entry)
        ? [...entry].sort()
        : schemaEntry(key, entry, (child) =>
            resolvedSchema(child, root, references)
          )
    ])
  )

  // Ignore only representation order and duplicate inclusive alternatives.
  // Exclusive-union multiplicity and literal array order remain exact.
  return schemaSets(resolved)
}

const schemaRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const flattenPureAlternatives = (schema: unknown): unknown[] =>
  schemaRecord(schema) &&
  Object.keys(schema).length === 1 &&
  Array.isArray(schema.anyOf)
    ? schema.anyOf.flatMap(flattenPureAlternatives)
    : [schema]

export const schemaSets = (schema: unknown): unknown => {
  if (Array.isArray(schema)) {
    return schema.map(schemaSets)
  }

  if (!schemaRecord(schema)) {
    return schema
  }

  const normalized = Object.fromEntries(
    Object.entries(schema)
      .sort(([a], [b]) => a.localeCompare(b))
      .filter(
        ([key, value]) => !(key === 'additionalProperties' && value === true)
      )
      .map(([key, value]) => [
        key,
        ['required', 'type', 'enum', 'anyOf', 'allOf', 'oneOf'].includes(key) &&
        Array.isArray(value)
          ? (schemaArrayKeys.has(key)
              ? value.map(schemaSets)
              : [...value]
            ).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
          : schemaEntry(key, value, schemaSets)
      ])
  )

  if (Array.isArray(normalized.anyOf)) {
    const alternatives = normalized.anyOf.flatMap(flattenPureAlternatives)

    normalized.anyOf = alternatives
      .filter(
        (value, index) =>
          !alternatives
            .slice(0, index)
            .some((previous) => isEqual(previous, value))
      )
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  }

  return normalized
}

export const exactResultAlternatives = (schema: unknown) => {
  const alternatives = unionAlternatives(resolvedSchema(schema)).map(schemaSets)
  const unique = alternatives.filter(
    (value, index) =>
      !alternatives.slice(0, index).some((previous) => isEqual(previous, value))
  )

  return unique.sort((a, b) =>
    JSON.stringify(a).localeCompare(JSON.stringify(b))
  )
}

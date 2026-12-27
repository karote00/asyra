import { contractReadArguments } from './design-discovery-contract'
import { AiDesignToolIds } from '../src/constants/ai-design'
import { operationInputIssue } from '@asyra/ai-agent-runtime/schema'

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const at = (schema: unknown, path: string): unknown =>
  path
    .split('/')
    .slice(1)
    .reduce<unknown>(
      (value, key) =>
        (record(value) || Array.isArray(value)) && Object.hasOwn(value, key)
          ? (value as Record<string, unknown>)[key]
          : undefined,
      schema
    )

const branches = (schema: unknown, path: unknown) => {
  const value = typeof path === 'string' ? at(schema, path) : undefined

  return Array.isArray(value) && value.every(record) ? value : undefined
}

const nodeTypes = (branch: Record<string, unknown>): string[] => {
  const type = record(branch.properties) ? branch.properties.type : undefined

  if (!record(type)) {
    return []
  }

  if (
    Array.isArray(type.enum) &&
    type.enum.every((value) => typeof value === 'string')
  ) {
    return type.enum
  }

  return typeof type.const === 'string' ? [type.const] : []
}

const operation = (branch: Record<string, unknown>) => {
  if (typeof branch['x-design-operation'] === 'string') {
    return branch['x-design-operation']
  }

  if (
    Array.isArray(branch.required) &&
    branch.required.length === 1 &&
    typeof branch.required[0] === 'string'
  ) {
    return branch.required[0]
  }
}

const structure = (schema: unknown) => {
  const declaration = record(schema)
    ? schema['x-design-input-scope']
    : undefined

  if (!record(schema) || !record(declaration)) {
    return
  }

  const variants =
    declaration.operationGroups === undefined
      ? [schema]
      : branches(schema, declaration.operationGroups)

  if (!variants?.length) {
    return
  }

  const groups = variants.map((variant) => ({
    schema: variant,
    operations: branches(variant, declaration.operations)
  }))
  const nodes =
    declaration.nodes === undefined ? [] : branches(schema, declaration.nodes)

  if (
    !nodes ||
    nodes.some((branch) => !nodeTypes(branch).length) ||
    groups.some(
      (group) =>
        !group.operations?.length ||
        group.operations.some((branch) => !operation(branch)) ||
        new Set(group.operations.map(operation)).size !==
          group.operations.length
    )
  ) {
    return
  }

  return {
    operations: groups.flatMap((group) => group.operations ?? []),
    nodes,
    declaration,
    groups
  }
}

const optionalInputChoices = (declaration: Record<string, unknown>) => [
  ...(Array.isArray(declaration.optionalInputs)
    ? declaration.optionalInputs
    : []),
  ...Object.keys(
    record(declaration.optionalInputPaths) ? declaration.optionalInputPaths : {}
  )
]

// Explicit owner opt-in, never a second capability/type registry.
export const workflowInputScopes = (schema: unknown) => {
  const source = structure(schema)

  return source
    ? {
        operations: [
          ...new Set(
            source.operations
              .map(operation)
              .filter((key): key is string => key !== undefined)
          )
        ],
        nodeTypes: source.nodes.flatMap(nodeTypes),
        optionalInputs: optionalInputChoices(source.declaration),
        ...(typeof source.declaration.selection === 'string'
          ? { selection: source.declaration.selection }
          : {})
      }
    : undefined
}

// The owner identifies the repeating node; its canonical member union owns
// compatibility. This is a read projection, never inference or input rewriting.
const projectRepetition = (
  source: NonNullable<ReturnType<typeof structure>>,
  selectedTypes: string[]
) => {
  const declaration = source.declaration.repetition

  if (declaration === undefined) {
    return
  }

  if (
    !record(declaration) ||
    typeof declaration.type !== 'string' ||
    typeof declaration.memberField !== 'string'
  ) {
    throw new Error('Invalid owner repetition declaration')
  }

  const repeatingType = declaration.type
  const candidates = source.nodes.filter((node) =>
    nodeTypes(node).includes(repeatingType)
  )
  const node = candidates[0]
  const properties = record(node?.properties) ? node.properties : undefined
  const members = properties?.[declaration.memberField]
  const items = record(members) ? members.items : undefined
  const alternatives = branches(node, '/oneOf')?.filter(
    (branch) => operation(branch) === declaration.memberField
  )

  if (
    candidates.length !== 1 ||
    !properties ||
    !record(members) ||
    !record(items) ||
    !Array.isArray(items.anyOf) ||
    !items.anyOf.every(
      (member) => record(member) && nodeTypes(member).length
    ) ||
    alternatives?.length !== 1
  ) {
    throw new Error('Invalid canonical repetition member contract')
  }

  // Explicit wrapper selection retains every canonical mode and member kind.
  if (selectedTypes.includes(declaration.type)) {
    return
  }

  const retained = items.anyOf.filter((member) =>
    nodeTypes(member).some((type) => selectedTypes.includes(type))
  )

  if (!retained.length) {
    return
  }

  return {
    ...node,
    oneOf: alternatives,
    properties: {
      ...properties,
      ...(record(alternatives[0].properties) ? alternatives[0].properties : {}),
      [declaration.memberField]: {
        ...members,
        items: { ...items, anyOf: retained }
      }
    }
  }
}

export const projectWorkflowInput = (input: unknown, scope: unknown) => {
  const choices = workflowInputScopes(input)

  const hasSupportedOperation =
    choices &&
    record(scope) &&
    !Object.keys(scope).some(
      (key) => !['operation', 'nodeTypes', 'optionalInputs'].includes(key)
    ) &&
    typeof scope.operation === 'string' &&
    choices.operations.includes(scope.operation)
  const hasInvalidNodeTypes =
    hasSupportedOperation &&
    !(scope.operation === 'repair' && scope.nodeTypes === undefined) &&
    (choices.nodeTypes.length > 0
      ? !Array.isArray(scope.nodeTypes) ||
        !scope.nodeTypes.length ||
        scope.nodeTypes.some((type) => !choices.nodeTypes.includes(type)) ||
        new Set(scope.nodeTypes).size !== scope.nodeTypes.length
      : scope.nodeTypes !== undefined)
  const hasInvalidOptionalInputs =
    hasSupportedOperation &&
    !hasInvalidNodeTypes &&
    scope.optionalInputs !== undefined &&
    (!Array.isArray(scope.optionalInputs) ||
      scope.optionalInputs.some(
        (field) =>
          !Array.isArray(choices.optionalInputs) ||
          !choices.optionalInputs.includes(field)
      ) ||
      new Set(scope.optionalInputs).size !== scope.optionalInputs.length)

  if (
    !hasSupportedOperation ||
    hasInvalidNodeTypes ||
    hasInvalidOptionalInputs
  ) {
    const invalid = ['operation', 'nodeTypes', 'optionalInputs'].filter(
      (field) => {
        if (!record(scope) || !choices) {
          return true
        }

        if (field === 'operation') {
          return !choices.operations.includes(String(scope.operation))
        }

        const values = scope[field]

        if (field === 'optionalInputs' && values === undefined) {
          return false
        }

        if (
          field === 'nodeTypes' &&
          scope.operation === 'repair' &&
          values === undefined
        ) {
          return false
        }

        if (field === 'nodeTypes' && !choices.nodeTypes.length) {
          return values !== undefined
        }

        const allowed =
          field === 'nodeTypes' ? choices.nodeTypes : choices.optionalInputs

        return (
          !Array.isArray(values) ||
          (field === 'nodeTypes' && values.length === 0) ||
          new Set(values).size !== values.length ||
          values.some(
            (value) => !Array.isArray(allowed) || !allowed.includes(value)
          )
        )
      }
    )

    throw new Error(
      `Unsupported inputScope: ${invalid.length ? invalid.join(', ') : 'extra fields'}. Select exact owner choices; do not infer aliases.`
    )
  }

  const selectedTypes: string[] = Array.isArray(scope.nodeTypes)
    ? scope.nodeTypes
    : []
  const schema = structuredClone(input) as Record<string, unknown>
  const source = structure(schema)

  if (!source) {
    throw new Error('Missing owner scope declaration')
  }

  const selected = source.operations.filter(
    (branch) => operation(branch) === scope.operation
  )

  if (!selected.length) {
    throw new Error('Missing inputScope operation')
  }

  const replace = (path: unknown, value: unknown, root: unknown = schema) => {
    if (typeof path !== 'string') {
      throw new Error('Invalid owner scope path')
    }

    const parent = at(root, path.slice(0, path.lastIndexOf('/')))

    if (!record(parent)) {
      throw new Error('Invalid owner scope parent')
    }

    parent[path.slice(path.lastIndexOf('/') + 1)] = value
  }

  if (source.declaration.operationGroups === undefined) {
    replace(source.declaration.operations, selected)
  } else {
    const variants = source.groups.flatMap((group) => {
      const matching = (group.operations ?? []).filter(
        (branch) => operation(branch) === scope.operation
      )

      if (!matching.length) {
        return []
      }

      replace(source.declaration.operations, matching, group.schema)

      return [group.schema]
    })

    replace(source.declaration.operationGroups, variants)
  }

  if (!record(schema.properties)) {
    throw new Error('Missing owner operation properties')
  }

  const optionalInputs = source.declaration.optionalInputs ?? []

  if (!Array.isArray(optionalInputs)) {
    throw new Error('Invalid optional input declaration')
  }

  for (const field of optionalInputs) {
    if (
      typeof field !== 'string' ||
      !Object.hasOwn(schema.properties, field) ||
      (Array.isArray(schema.required) && schema.required.includes(field)) ||
      source.operations.some(
        (branch) =>
          Array.isArray(branch.required) && branch.required.includes(field)
      )
    ) {
      throw new Error('Only optional canonical root inputs may be selected')
    }

    if (
      !Array.isArray(scope.optionalInputs) ||
      !scope.optionalInputs.includes(field)
    ) {
      schema.properties[field] = false
    }
  }

  const optionalPaths = source.declaration.optionalInputPaths

  if (optionalPaths !== undefined && !record(optionalPaths)) {
    throw new Error('Invalid optional input paths')
  }

  for (const [group, paths] of Object.entries(optionalPaths ?? {})) {
    if (
      !Array.isArray(paths) ||
      !paths.length ||
      optionalInputs.includes(group)
    ) {
      throw new Error('Invalid optional input group')
    }

    for (const path of paths) {
      if (typeof path !== 'string' || !path.includes('/properties/')) {
        throw new Error(
          'Optional input paths must address canonical properties'
        )
      }

      const split = path.lastIndexOf('/properties/')
      const owner = at(schema, path.slice(0, split))
      const field = path.slice(split + '/properties/'.length)

      if (
        !record(owner) ||
        !record(owner.properties) ||
        !Object.hasOwn(owner.properties, field) ||
        (Array.isArray(owner.required) && owner.required.includes(field))
      ) {
        throw new Error('Only optional canonical properties may be selected')
      }

      if (
        !Array.isArray(scope.optionalInputs) ||
        !scope.optionalInputs.includes(group)
      ) {
        owner.properties[field] = false
      }
    }
  }

  const projectedProperties = schema.properties

  // Excluding a required member makes this negative alternative unreachable.
  // Keep selected and unrelated cross-field restrictions exactly as authored.
  if (
    record(schema.not) &&
    Array.isArray(schema.not.required) &&
    schema.not.required.some(
      (key) => typeof key === 'string' && projectedProperties[key] === false
    )
  ) {
    delete schema.not
  }

  for (const [key, constraint] of Object.entries(
    record(selected[0].properties) ? selected[0].properties : {}
  )) {
    if (
      constraint === false &&
      selected.every(
        (branch) =>
          record(branch.properties) && branch.properties[key] === false
      )
    ) {
      schema.properties[key] = false
    }
  }

  // Every composition branch validates this same instance. A parent-forbidden
  // property is unreachable there too; child instances keep their own contracts.
  const exclude = (value: unknown, inherited: readonly string[]): void => {
    if (!record(value)) {
      return
    }

    const properties = record(value.properties) ? value.properties : undefined
    const prohibited = [
      ...new Set([
        ...inherited,
        ...Object.entries(properties ?? {}).flatMap(([key, item]) =>
          item === false ? [key] : []
        )
      ])
    ]

    if (properties) {
      for (const key of prohibited) {
        if (Object.hasOwn(properties, key)) {
          properties[key] = false
        }
      }
    }

    for (const mode of ['oneOf', 'anyOf', 'allOf']) {
      if (Array.isArray(value[mode])) {
        value[mode].forEach((branch) => exclude(branch, prohibited))
      }
    }
  }

  exclude(schema, [])
  const repetition = projectRepetition(source, selectedTypes)

  if (source.declaration.nodes !== undefined && selectedTypes.length) {
    replace(source.declaration.nodes, [
      ...source.nodes.flatMap((branch) => {
        const retained = nodeTypes(branch).filter((type) =>
          selectedTypes.includes(type)
        )

        if (!retained.length) {
          return []
        }

        const properties = branch.properties as Record<string, unknown>
        const type = properties.type as Record<string, unknown>
        const alternatives = Array.isArray(branch.anyOf)
          ? branch.anyOf.filter(
              (alternative) =>
                !record(alternative) ||
                !nodeTypes(alternative).length ||
                nodeTypes(alternative).some((type) => retained.includes(type))
            )
          : undefined
        // A closed object already rejects names absent from properties. Remove
        // fields forbidden by every retained alternative, preserving that rule.
        const excluded = new Set(
          branch.additionalProperties === false && alternatives?.length
            ? Object.keys(properties).filter((name) =>
                alternatives.every(
                  (alternative) =>
                    record(alternative) &&
                    record(alternative.properties) &&
                    alternative.properties[name] === false
                )
              )
            : []
        )

        const included = (values: Record<string, unknown>) =>
          Object.fromEntries(
            Object.entries(values).filter(([name]) => !excluded.has(name))
          )

        return [
          {
            ...branch,
            ...(alternatives
              ? {
                  anyOf: alternatives.map((alternative) =>
                    record(alternative) && record(alternative.properties)
                      ? {
                          ...alternative,
                          properties: included(alternative.properties)
                        }
                      : alternative
                  )
                }
              : {}),
            properties: {
              ...included(properties),
              type: { ...type, ...(type.enum ? { enum: retained } : {}) }
            }
          }
        ]
      }),
      ...(repetition ? [repetition] : [])
    ])
  }

  delete schema['x-design-input-scope']
  if (Array.isArray(schema.examples)) {
    const selected = Array.isArray(scope.optionalInputs)
      ? scope.optionalInputs
      : []

    schema.examples = schema.examples
      .filter((example) => !operationInputIssue(example, schema))
      .map((example) => {
        const kinds = new Set<string>()

        // These are validated owner-authored examples, not arbitrary user data.
        const visit = (value: unknown) => {
          if (Array.isArray(value)) {
            value.forEach(visit)
          } else if (record(value)) {
            if (
              typeof value.type === 'string' &&
              selectedTypes.includes(value.type)
            ) {
              kinds.add(value.type)
            }

            Object.values(value).forEach(visit)
          }
        }

        visit(example)

        return {
          example,
          coverage: kinds.size,
          optional: selected.filter(
            (key) =>
              typeof key === 'string' &&
              record(example) &&
              Object.hasOwn(example, key)
          ).length
        }
      })
      .sort(
        (left, right) =>
          right.optional - left.optional || right.coverage - left.coverage
      )
      .map(({ example }) => example)
  }

  // Retain exact recursive reference closure. This changes only the read projection;
  // execution continues to validate the complete canonical schema.
  const definitions = record(schema.$defs) ? schema.$defs : {}

  delete schema.$defs
  const used = new Set<string>()

  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit)

      return
    }

    if (!record(value)) {
      return
    }

    if (typeof value.$ref === 'string' && value.$ref.startsWith('#/$defs/')) {
      const key = value.$ref
        .slice(8)
        .split('/')[0]
        .replace(/~1/g, '/')
        .replace(/~0/g, '~')

      if (!used.has(key)) {
        used.add(key)
        visit(definitions[key])
      }
    }

    Object.values(value).forEach(visit)
  }

  visit(schema)
  schema.$defs = Object.fromEntries(
    [...used].map((key) => [key, definitions[key]])
  )

  return schema
}

/** Select only owner-declared success alternatives; failures keep their own contract. */
export const projectWorkflowResult = (
  input: unknown,
  output: unknown,
  scope: unknown,
  stage: 'outputSchema' | 'partialOutputSchema' | 'recoveryOutputSchema'
) => {
  const source = structure(input)
  const declaration = source?.declaration.resultOperations

  if (declaration === undefined) {
    return output
  }

  if (!record(declaration)) {
    throw new Error('Invalid owner result operation declaration')
  }

  const path = declaration[stage]

  if (path === undefined) {
    return output
  }

  // Invalid caller selection belongs to input projection and its owner-issued
  // corrective query. Result projection must not replace that recovery.
  if (
    !record(scope) ||
    !source?.operations.some((branch) => operation(branch) === scope.operation)
  ) {
    return output
  }

  const alternatives = branches(output, path)

  if (
    typeof path !== 'string' ||
    !record(output) ||
    !record(scope) ||
    typeof scope.operation !== 'string' ||
    !alternatives?.length ||
    alternatives.some((branch) => !operation(branch)) ||
    new Set(alternatives.map(operation)).size !== alternatives.length
  ) {
    throw new Error('Invalid owner result operation declaration')
  }

  const selected = alternatives.filter(
    (branch) => operation(branch) === scope.operation
  )

  if (selected.length !== 1) {
    throw new Error('Missing owner result operation')
  }

  const result = structuredClone(output)
  const parent = at(result, path.slice(0, path.lastIndexOf('/')))

  if (!record(parent)) {
    throw new Error('Invalid owner result operation path')
  }

  parent[path.slice(path.lastIndexOf('/') + 1)] = selected

  return result
}

/** Select the same executable owner example for native declarations and usage. */
export const workflowInvocationExample = (schema: unknown) =>
  record(schema) && Array.isArray(schema.examples)
    ? schema.examples.find(
        (value) => record(value) && !operationInputIssue(value, schema)
      )
    : undefined

/** A lossless JSON Schema projection; no separate parameter grammar or validator. */
export const workflowUsageParameters = (input: unknown) => {
  if (!record(input)) {
    throw new Error('Missing canonical input')
  }

  const maps = [
    'properties',
    '$defs',
    'definitions',
    'patternProperties',
    'dependentSchemas'
  ]
  const lists = ['anyOf', 'oneOf', 'allOf', 'prefixItems']
  const singles = [
    'items',
    'additionalProperties',
    'propertyNames',
    'not',
    'if',
    'then',
    'else',
    'contains',
    'unevaluatedProperties'
  ]

  const mapChildren = (
    schema: Record<string, unknown>,
    visit: (child: unknown) => unknown
  ): Record<string, unknown> => {
    const result = { ...schema }

    // Callers deliver one selected example in the native schema or usage invocation.
    delete result.examples
    if (result.additionalProperties === true) {
      delete result.additionalProperties
    }

    for (const key of maps) {
      if (record(result[key])) {
        result[key] = Object.fromEntries(
          Object.entries(result[key]).map(([name, child]) => [
            name,
            visit(child)
          ])
        )
      }
    }

    for (const key of lists) {
      if (Array.isArray(result[key])) {
        result[key] = result[key].map(visit)
      }
    }

    for (const key of singles) {
      if (Object.hasOwn(result, key)) {
        result[key] = visit(result[key])
      }
    }

    return result
  }

  // A reference may address a descendant rather than an entire definition.
  // Replacing one of its ancestors with a ref would erase that JSON Pointer.
  const addressedAncestors = new WeakSet<object>()

  const preserveAddresses = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(preserveAddresses)

      return
    }

    if (!record(value)) {
      return
    }

    if (typeof value.$ref === 'string' && value.$ref.startsWith('#/')) {
      let ancestor: unknown = input

      for (const part of value.$ref.slice(2).split('/')) {
        if (!record(ancestor) && !Array.isArray(ancestor)) {
          break
        }

        addressedAncestors.add(ancestor)
        const key = part.replace(/~1/g, '/').replace(/~0/g, '~')

        ancestor = Object.hasOwn(ancestor, key)
          ? (ancestor as Record<string, unknown>)[key]
          : undefined
      }
    }

    Object.values(value).forEach(preserveAddresses)
  }

  preserveAddresses(input)
  const counts = new Map<string, number>()
  // Only normalized nodes participate. Their children are final before union
  // deduplication, counting and projection. A new call gets a fresh index.
  const keys = new WeakMap<object, string>()

  const normalizedKey = (node: unknown): string => {
    if (!record(node)) {
      return JSON.stringify(node)
    }

    let key = keys.get(node)

    if (key === undefined) {
      key = JSON.stringify(node)
      keys.set(node, key)
    }

    return key
  }

  const normalize = (value: unknown): unknown => {
    if (!record(value)) {
      return value
    }

    let source = value

    if (!addressedAncestors.has(value)) {
      if (Array.isArray(value.anyOf)) {
        const groups = new Map<
          string | symbol,
          Record<string, unknown> | unknown
        >()

        for (const branch of value.anyOf) {
          if (
            !record(branch) ||
            addressedAncestors.has(branch) ||
            !Array.isArray(branch.anyOf)
          ) {
            groups.set(Symbol(), branch)
            continue
          }

          const { anyOf, ...common } = branch
          const key = JSON.stringify(common)
          const previous = groups.get(key)

          groups.set(key, {
            ...common,
            anyOf: [
              ...(record(previous) && Array.isArray(previous.anyOf)
                ? previous.anyOf
                : []),
              ...anyOf
            ]
          })
        }

        source = { ...value, anyOf: [...groups.values()] }
      }
    }

    const result = mapChildren(source, normalize)

    if (addressedAncestors.has(value)) {
      addressedAncestors.add(result)
    } else {
      // Union/intersection are associative and idempotent. Exclusive unions
      // are not; annotations and pointer-addressed branch positions stay intact.
      for (const key of ['anyOf', 'allOf']) {
        if (!Array.isArray(result[key])) {
          continue
        }

        const alternatives = result[key].flatMap((branch) =>
          record(branch) &&
          !addressedAncestors.has(branch) &&
          Object.keys(branch).length === 1 &&
          Array.isArray(branch[key])
            ? branch[key]
            : [branch]
        )

        result[key] = [
          ...new Map(
            alternatives.map((branch) => [normalizedKey(branch), branch])
          ).values()
        ]
      }
    }

    return result
  }

  const root = normalize(input) as Record<string, unknown>

  // Price the final normalized tree, not nodes removed or merged along the way.
  const countNodes = (value: unknown): void => {
    if (!record(value)) {
      return
    }

    const key = normalizedKey(value)

    counts.set(key, (counts.get(key) ?? 0) + 1)
    for (const name of maps) {
      if (record(value[name])) {
        Object.values(value[name]).forEach(countNodes)
      }
    }

    for (const name of lists) {
      if (Array.isArray(value[name])) {
        value[name].forEach(countNodes)
      }
    }

    for (const name of singles) {
      if (Object.hasOwn(value, name)) {
        countNodes(value[name])
      }
    }
  }

  countNodes(root)
  const definitions = record(root.$defs) ? { ...root.$defs } : {}
  const references = new Map<string, string>()
  let sequence = 0

  const project = (value: unknown): unknown => {
    if (!record(value)) {
      return value
    }

    const key = normalizedKey(value)
    const count = counts.get(key) ?? 1

    if (!addressedAncestors.has(value) && references.has(key)) {
      return { $ref: '#/$defs/' + references.get(key) }
    }

    const result = mapChildren(value, project)

    if (count < 2 || addressedAncestors.has(value)) {
      return result
    }

    let name: string

    do {
      name = (++sequence).toString(36)
    } while (Object.hasOwn(definitions, name))

    const reference = { $ref: '#/$defs/' + name }
    const size = JSON.stringify(result).length

    if (
      count * (size - JSON.stringify(reference).length) <=
      size + name.length + 4
    ) {
      return result
    }

    definitions[name] = result
    references.set(key, name)

    return reference
  }

  // Existing references remain rooted at the same definitions, never renamed.
  const { $defs, ...body } = root
  const originalDefinitions = record($defs) ? $defs : {}

  const result = mapChildren(body, project)

  for (const [name, definition] of Object.entries(originalDefinitions)) {
    definitions[name] = project(definition)
  }

  const used = new Set(Object.keys(originalDefinitions))

  const retain = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(retain)

      return
    }

    if (!record(value)) {
      return
    }

    if (typeof value.$ref === 'string' && value.$ref.startsWith('#/$defs/')) {
      const name = value.$ref
        .slice(8)
        .split('/')[0]
        .replace(/~1/g, '/')
        .replace(/~0/g, '~')

      if (!used.has(name)) {
        used.add(name)
        retain(definitions[name])
      }
    }

    Object.values(value).forEach(retain)
  }

  retain(result)
  Object.keys(originalDefinitions).forEach((name) => retain(definitions[name]))
  for (const name of Object.keys(definitions)) {
    if (!used.has(name)) {
      Reflect.deleteProperty(definitions, name)
    }
  }

  // Parent sharing changes child occurrence counts. Price references in the
  // retained graph, not the expanded input, before publishing indirection.
  const retainedCounts = new Map<string, number>()

  const countReferences = (value: unknown): void => {
    if (!record(value)) {
      return
    }

    if (typeof value.$ref === 'string') {
      retainedCounts.set(value.$ref, (retainedCounts.get(value.$ref) ?? 0) + 1)
    }

    for (const key of maps) {
      if (record(value[key])) {
        Object.values(value[key]).forEach(countReferences)
      }
    }

    for (const key of lists) {
      if (Array.isArray(value[key])) {
        value[key].forEach(countReferences)
      }
    }

    for (const key of singles) {
      if (Object.hasOwn(value, key)) {
        countReferences(value[key])
      }
    }
  }

  countReferences(result)
  Object.values(definitions).forEach(countReferences)
  const inline = new Set(
    Object.entries(definitions).flatMap(([name, definition]) => {
      if (Object.hasOwn(originalDefinitions, name)) {
        return []
      }

      const ref = '#/$defs/' + name
      const count = retainedCounts.get(ref) ?? 0
      const size = JSON.stringify(definition).length
      const referenceSize = JSON.stringify({ $ref: ref }).length

      return count * size <= count * referenceSize + size + name.length + 4
        ? [name]
        : []
    })
  )

  const expand = (value: unknown): unknown => {
    if (!record(value)) {
      return value
    }

    if (Object.keys(value).length === 1 && typeof value.$ref === 'string') {
      const name = value.$ref.slice(8)

      if (value.$ref.startsWith('#/$defs/') && inline.has(name)) {
        return expand(definitions[name])
      }
    }

    return mapChildren(value, expand)
  }

  const published = mapChildren(result, expand)
  const retainedDefinitions = Object.fromEntries(
    Object.entries(definitions)
      .filter(([name]) => !inline.has(name))
      .map(([name, definition]) => [name, expand(definition)])
  )

  if (Object.keys(retainedDefinitions).length) {
    published.$defs = retainedDefinitions
  }

  return published
}

export const workflowUsageGuide = (input: unknown, scope: unknown) => {
  const source = structure(input)
  const usage = source?.declaration.usage

  if (
    !source ||
    !record(scope) ||
    !record(usage) ||
    !record(usage.operations) ||
    typeof scope.operation !== 'string' ||
    typeof usage.operations[scope.operation] !== 'string' ||
    !['instructions', 'results', 'recovery'].every(
      (key) => typeof usage[key] === 'string' && usage[key].length > 0
    )
  ) {
    throw new Error(
      'The owner does not publish a selected usage guide; request the full contract.'
    )
  }

  return {
    instructions: `${usage.instructions} ${usage.operations[scope.operation]} ${usage.results}`,
    ...(Array.isArray(usage.resultPaths)
      ? { resultPaths: usage.resultPaths }
      : {}),
    optionalInputs: optionalInputChoices(source.declaration),
    selection:
      typeof usage.selection === 'string'
        ? usage.selection
        : 'Select only optional input groups needed by this operation. Omitted groups need no reread.',
    recovery: usage.recovery
  }
}

/** Project one selected owner's query contract; never enumerate the catalog. */
export const workflowQueryGuidance = (name: string, input: unknown) => {
  const choices = workflowInputScopes(input)
  const source = structure(input)

  if (!choices || !source) {
    return
  }

  const example = source.declaration.queryExample

  // Authored examples cannot bypass the same scope admission used by discovery.
  projectWorkflowInput(input, example)
  const usage = source.declaration.usage
  const meanings =
    record(usage) && record(usage.operations) ? usage.operations : {}

  return {
    inputScopes: {
      operations: choices.operations,
      nodeTypes: choices.nodeTypes,
      optionalInputs: choices.optionalInputs,
      ...(choices.selection !== undefined
        ? { selection: choices.selection }
        : {})
    },
    operationUsage: Object.fromEntries(
      choices.operations.map((key) => [key, meanings[key]])
    ),
    example: {
      tool: AiDesignToolIds.READ_DESIGN_RESOURCES,
      arguments: contractReadArguments({
        names: [name],
        view: 'usage',
        inputScope: example
      })
    }
  }
}

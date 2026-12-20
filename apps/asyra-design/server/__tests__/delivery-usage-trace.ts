import { equivalentDeliveredSchema } from './schema-equivalence'
import { isRecord } from '@asyra/utils'
import lodash from 'lodash'
import * as workflowOwner from '../design-workflow-discovery'
import { afterAll, afterEach, expect, vi } from 'vitest'

const { isEqual } = lodash

// Authority: ai-execution-flow.md, Selected operation contract delivery; and
// ai-conversation-verification.md, Required proof for every verification method.
// Observe the actual discovery producer and compare its delivered schema using
// the independent structural oracle. Lineage alone cannot prove preservation.
// Independent semantic controls and formal owner/provider suites remain required.
export const originalUsageProjection = workflowOwner.workflowUsageParameters
export const usageProjection = vi.spyOn(
  workflowOwner,
  'workflowUsageParameters'
)
export const originalScopeProjection = workflowOwner.projectWorkflowInput
export const scopeProjection = vi.spyOn(workflowOwner, 'projectWorkflowInput')

afterEach(() => {
  usageProjection.mockClear()
  scopeProjection.mockClear()
})
afterAll(() => {
  usageProjection.mockRestore()
  scopeProjection.mockRestore()
})

export const schemaProperty = (schema: unknown, name: string): unknown => {
  if (
    !isRecord(schema) ||
    !isRecord(schema.properties) ||
    !Object.hasOwn(schema.properties, name)
  ) {
    throw new Error('Missing declared schema property: ' + name)
  }

  return schema.properties[name]
}

export const observedUsageSource = (delivered: unknown): unknown => {
  const index = usageProjection.mock.results.findIndex(
    (result) => result.type === 'return' && isEqual(result.value, delivered)
  )

  expect(
    index,
    'Delivered schema must be an actual producer output'
  ).toBeGreaterThanOrEqual(0)

  const source = usageProjection.mock.calls[index][0]

  expect(
    equivalentDeliveredSchema(delivered, source),
    'Delivered schema must preserve source constraints'
  ).toBe(true)

  return source
}

// Independent expectations for the sole opted-in owner. Never call its scope
// selector/projector or inspect their returned values to construct an oracle.
// All node kinds are selected here, so their complete canonical contracts remain.
// Narrow node/repetition behavior has separate semantic owner regressions.
export const canonicalWorkflowScope = (
  input: unknown,
  scope: unknown
): unknown => {
  if (!isRecord(input) || !isRecord(scope) || !Array.isArray(input.oneOf)) {
    throw new Error('Missing canonical workflow scope')
  }

  const expected = structuredClone(input)
  const properties = expected.properties
  const definitions = expected.$defs

  if (!isRecord(properties) || !isRecord(definitions)) {
    throw new Error('Missing canonical workflow properties')
  }

  const operations = input.oneOf.filter(isRecord)

  expect(operations.map((branch) => branch.required)).toEqual([
    ['draft'],
    ['repair'],
    ['parts']
  ])
  const branch = operations.find((entry) =>
    isEqual(entry.required, [scope.operation])
  )

  if (!branch || !isRecord(branch.properties)) {
    throw new Error('Missing canonical operation alternative')
  }

  expected.oneOf = [structuredClone(branch)]
  delete expected['x-design-input-scope']
  for (const [name, constraint] of Object.entries(branch.properties)) {
    expect(constraint, 'Operation exclusions must be explicit').toBe(false)
    properties[name] = false
  }

  const selected = Array.isArray(scope.optionalInputs)
    ? scope.optionalInputs
    : []

  for (const name of ['retain', 'delivery']) {
    expect(
      Object.hasOwn(properties, name),
      'Host-only control in operation arguments'
    ).toBe(false)
  }

  const draft = definitions.readyDraft
  const node = definitions.node

  if (!isRecord(draft) || !isRecord(node) || !Array.isArray(node.anyOf)) {
    throw new Error('Missing canonical draft and node contracts')
  }

  const nodes = node.anyOf.filter(isRecord)
  const kinds = nodes.flatMap((entry) => {
    const type = schemaProperty(entry, 'type')

    if (!isRecord(type)) {
      throw new Error('Missing canonical node discriminator')
    }

    return Array.isArray(type.enum) ? type.enum : [type.const]
  })

  expect(scope.nodeTypes).toEqual(kinds)
  const ordinaryNode = nodes.find((entry) => {
    const type = schemaProperty(entry, 'type')

    return (
      isRecord(type) &&
      Array.isArray(type.enum) &&
      type.enum.includes('group') &&
      type.enum.includes('frame')
    )
  })

  if (!ordinaryNode) {
    throw new Error('Missing canonical ordinary-node contract')
  }

  const optionalGroups = [
    {
      name: 'layout',
      owners: [draft, ordinaryNode],
      fields: ['layout', 'padding', 'gap', 'columns', 'align']
    },
    { name: 'relations', owners: [draft], fields: ['relations'] },
    { name: 'sharedFills', owners: [draft], fields: ['sharedFills'] }
  ]

  for (const group of optionalGroups) {
    for (const owner of group.owners) {
      if (!isRecord(owner.properties)) {
        throw new Error('Missing canonical authoring fields')
      }

      for (const name of group.fields) {
        expect(Object.hasOwn(owner.properties, name)).toBe(true)
        if (!selected.includes(group.name)) {
          owner.properties[name] = false
        }
      }
    }
  }

  return expected
}

export const assertScopedParameters = (
  delivered: unknown,
  canonical: unknown,
  scope: unknown,
  registered = false
) => {
  const parameterSource = observedUsageSource(delivered)

  if (!isRecord(parameterSource)) {
    throw new Error('Missing actual parameter source')
  }

  const params = registered
    ? schemaProperty(parameterSource, 'input')
    : parameterSource

  expect(
    equivalentDeliveredSchema(params, canonicalWorkflowScope(canonical, scope)),
    'Selected contract must preserve canonical scope constraints'
  ).toBe(true)
}

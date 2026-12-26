import { createLocalReferenceTools } from '../local-reference-tools'
import { expect, vi } from 'vitest'
import { createBasicApiActions } from '../../src/ai/basic-api-actions'
import { createAiToolContract } from '@asyra/ai-agent-runtime'
import { createLocalOperationTools } from '../local-operation-tools'
import { invokeLocalTool } from '../local-tool-invocation'

export const referenceImportCases = (names: string[]) =>
  names.flatMap((name) =>
    [
      'import reference image url',
      'import reference image from url',
      'import an image from a reference url'
    ].map((query) => ({ name, query }))
  )

export async function verifyReferenceImport({
  name,
  query
}: {
  name: string
  query: string
}) {
  const dispatch = vi.fn()
  const owner = createLocalOperationTools(
    createBasicApiActions().map(createAiToolContract),
    {
      modelActions: (a) => a,

      resolveBatch: (v) => v
    },
    dispatch,
    {
      getNativeTools: () => [
        {
          ...createLocalReferenceTools(vi.fn(), vi.fn()).definitions[0],
          name,
          namespace: 'sources'
        }
      ]
    }
  )
  const definition = owner.definitions.find(
    (d) => d.name === 'search_design_tools'
  )

  if (!definition) {
    throw Error('Missing discovery')
  }

  const reply = await invokeLocalTool(
    owner,
    definition,
    { query },
    new AbortController().signal
  )
  const value = JSON.parse(reply.text)

  expect(reply.success, reply.text).toBe(true)
  expect(value.tools[0].rank).toBe(1)
  expect(value.tools[0].match.unmatchedTerms).toEqual([])
  expect(value.tools[0].usageGuide).toBeUndefined()
  expect(value.tools[0].operationParameters).toEqual(
    createLocalReferenceTools(vi.fn(), vi.fn()).definitions[0].inputSchema
  )
  const read = owner.definitions.find((d) => d.name === 'read_design_resources')

  if (!read) {
    throw new Error('Missing contract read owner')
  }

  const acquired = await invokeLocalTool(
    owner,
    read,
    value.tools[0].usage.arguments,
    new AbortController().signal
  )

  expect(acquired.success, acquired.text).toBe(true)
  expect(JSON.parse(acquired.text).tools[0].usageGuide.parameters).toBeDefined()
  expect(value.tools[0].execution).toEqual({
    kind: 'host-operation',
    tool: 'execute_design',
    operation: 'sources.' + name
  })
  expect(dispatch).not.toHaveBeenCalled()
}

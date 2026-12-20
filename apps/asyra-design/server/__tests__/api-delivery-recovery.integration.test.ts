// @vitest-environment node
import { createDeliveryAuditFixture } from './delivery-audit-fixture'
import { setImmediate } from 'node:timers/promises'
import { operationInputIssue } from '@asyra/ai-agent-runtime/schema'
import { afterEach, expect, it } from 'vitest'

// Allow the Vitest progress channel to drain between synchronous probes.
afterEach(() => setImmediate())

// Canonical input rejection is a continuation contract, not merely a thrown error.
it.each(
  [
    {
      name: 'record_design_facts',
      key: 'facts',
      note: { statement: 'Original' }
    },
    {
      name: 'record_design_calculations',
      key: 'calculations',
      note: { value: 12, unit: 'px' }
    }
  ].flatMap((entry) =>
    ['native', 'registered', 'sequence', 'staged'].map((route) => ({
      ...entry,
      route
    }))
  )
)(
  '$name keeps duplicate note IDs correctable through $route Host delivery',
  async ({ name, key, note, route }) => {
    const current = createDeliveryAuditFixture()

    try {
      const qualifiedName = 'design_operations.' + name
      const input = {
        [key]: [
          { id: 'same', ...note },
          { id: 'same', ...note }
        ]
      }
      const definition = current.host
        .definitions()
        .find((entry) => entry.registeredName === qualifiedName)

      if (!definition) {
        throw new Error('Missing registered note owner: ' + qualifiedName)
      }

      expect(operationInputIssue(input, definition.inputSchema)).toBeUndefined()

      const call = (value: unknown) => {
        if (route === 'registered') {
          return current.host.invoke({
            name: 'tool_library.invoke_tool',
            input: {
              name: qualifiedName,
              revision: definition.revision,
              input: value
            }
          })
        }

        if (route === 'sequence' || route === 'staged') {
          const operations = [
            { id: 'notes', name: qualifiedName, arguments: value }
          ]

          return current.host.invoke({
            name: 'design_operations.execute_design',
            input:
              route === 'sequence'
                ? { operations }
                : {
                    stages: [
                      {
                        id: 'notes',
                        operations,
                        apply: [
                          {
                            id: 'read-notes',
                            name: qualifiedName,
                            arguments: {}
                          }
                        ]
                      }
                    ]
                  }
          })
        }

        return current.host.invoke({ name: qualifiedName, input: value })
      }

      const rejected = await call(input)

      expect.soft(rejected.text).toContain('TOOL_INPUT_INVALID')
      expect
        .soft(rejected.outcome.settlement, rejected.text)
        .toBe('not-started')

      const unchanged = await current.host.invoke({
        name: qualifiedName,
        input: {}
      })

      expect(JSON.parse(unchanged.text)[key]).toEqual([])
      const corrected = await call({ [key]: [{ id: 'same', ...note }] })

      expect(corrected.success, corrected.text).toBe(true)
      const stored = await current.host.invoke({
        name: qualifiedName,
        input: {}
      })

      expect(JSON.parse(stored.text)[key]).toEqual([{ id: 'same', ...note }])
      expect(current.execute).not.toHaveBeenCalled()
    } finally {
      await current.dispose()
    }
  }
)
it.each(['sequence', 'staged'])(
  'preserves completed note updates when a later %s update needs correction',
  async (route) => {
    const current = createDeliveryAuditFixture()
    const name = 'design_operations.record_design_facts'

    const writes = () =>
      current.operationCalls.mock.calls.filter(
        ([operation, input]) =>
          operation === 'record_design_facts' &&
          Object.hasOwn(input as object, 'facts')
      ).length

    try {
      const first = { id: 'first', statement: 'Keep this completed note' }
      const second = { id: 'second', statement: 'Correct this note' }
      const operations = [
        { id: 'first', name, arguments: { facts: [first] } },
        { id: 'second', name, arguments: { facts: [second, second] } }
      ]
      const rejected = await current.host.invoke({
        name: 'design_operations.execute_design',
        input:
          route === 'sequence'
            ? { operations }
            : {
                stages: [
                  {
                    id: 'notes',
                    operations: [operations[0]],
                    apply: [operations[1]]
                  }
                ]
              }
      })

      expect(rejected.success).toBe(false)
      expect(rejected.outcome.settlement, rejected.text).toBe('partial')

      expect(writes()).toBe(2)
      const retained = await current.host.invoke({ name, input: {} })

      expect(JSON.parse(retained.text).facts).toEqual([first])
      const corrected = await current.host.invoke({
        name: 'design_operations.execute_design',
        input: {
          operations: [{ id: 'second', name, arguments: { facts: [second] } }]
        }
      })

      expect(corrected.success, corrected.text).toBe(true)
      expect(writes()).toBe(3)
      const result = await current.host.invoke({ name, input: {} })

      expect(JSON.parse(result.text).facts).toEqual([first, second])
      expect(current.execute).not.toHaveBeenCalled()
    } finally {
      await current.dispose()
    }
  }
)

it.each([false, true])(
  'keeps native-only lookup rejection and native correction consistent with a known sibling: %s',
  async (includeKnown) => {
    const current = createDeliveryAuditFixture()
    const definition = current.host
      .definitions()
      .find(
        (tool) =>
          tool.registeredName === 'design_operations.read_design_resources'
      )

    if (!definition) {
      throw new Error('Missing contract lookup registration')
    }

    try {
      const input = {
        names: [
          ...(includeKnown ? ['design_operations.record_design_facts'] : []),
          'design_operations.missing_note_owner'
        ],
        view: 'usage'
      }
      const rejected = await current.host.invoke({
        name: 'tool_library.invoke_tool',
        input: {
          name: definition.registeredName,
          revision: definition.revision,
          input
        }
      })

      expect(rejected.outcome.settlement, rejected.text).toBe('not-started')
      expect(rejected.text).toContain('TOOL_INPUT_INVALID')

      const reply = await current.host.invoke({
        name: definition.registeredName,
        input
      })

      expect(reply.outcome.settlement, reply.text).toBe('completed')
      expect(reply.text).toContain('IDENTITY_UNRESOLVED')

      expect(current.execute).not.toHaveBeenCalled()
    } finally {
      await current.dispose()
    }
  }
)

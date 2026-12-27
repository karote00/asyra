import { expect, it, vi } from 'vitest'
import { createLocalDesignTools } from '../local-design-tools'
import {
  createDesignPreparationSession,
  prepareDesign,
  prepareDesignAsync
} from '../design-preparation'
import { AiActionNames } from '../../src/constants/ai-actions'
import { createHash } from 'node:crypto'
import {
  deliverPreparedDesign,
  type PreparedDesign,
  type PreparedDesignDelivery
} from '../../src/ai/prepared-design'
import {
  admitPreparedDesign,
  admitPreparedDesignDelivery
} from '../../src/ai/prepared-design-admission'
import { actions, readPreparedFixture } from './prepared-delivery-fixture'
import * as prepared from '../../src/ai/prepared-design'

const fixture = readPreparedFixture()

it('delivers the saved prepared input with at least fifteen percent fewer bytes and no repeated compilation', async () => {
  const compile = vi.fn<typeof prepareDesignAsync>(
    (signal, input, _identity, ...rest) =>
      prepareDesignAsync(signal, input, fixture.source.identity, ...rest)
  )
  const session = createDesignPreparationSession(prepareDesign, compile)
  const owner = createLocalDesignTools(actions, session)
  const receipt = JSON.parse(
    await owner.call(
      'prepare_design',
      { draft: fixture.request.draft },
      new AbortController().signal
    )
  )
  const batch = {
    batchId: 'apply',
    actions: [
      {
        id: 'apply',
        name: AiActionNames.APPLY_PREPARED_DESIGN,
        arguments: { artifactId: receipt.artifactId },
        summary: 'Apply saved drawing'
      }
    ]
  }
  const first = owner.resolveBatch(batch).actions[0].arguments
  const second = owner.resolveBatch(batch).actions[0].arguments

  expect(compile).toHaveBeenCalledTimes(1)
  expect(second).toEqual(first)
  const bytes = Buffer.byteLength(JSON.stringify(first))

  expect(bytes).toBeLessThanOrEqual(fixture.source.preparedBytes * 0.85)
  expect(first).not.toHaveProperty('design.keyToId')
  const delivered = (first as { design: PreparedDesignDelivery }).design

  expect(
    admitPreparedDesignDelivery(JSON.parse(JSON.stringify(delivered)))
  ).toEqual(fixture.prepared.design)
  expect(
    createHash('sha256').update(JSON.stringify(fixture.prepared)).digest('hex')
  ).toBe(fixture.source.preparedSha256)
  const canonical = session.resolve(receipt.artifactId)

  // Only redundant identity fields are projected; retained geometry is not compiled.
  expect(delivered.entries[1].descriptor.points).not.toBe(
    canonical.entries[1].descriptor.points
  )
  expect(delivered.entries[1].descriptor.fills).toBe(
    canonical.entries[1].descriptor.fills
  )
  const clone = vi.spyOn(globalThis, 'structuredClone')

  try {
    admitPreparedDesignDelivery(delivered)
    expect(clone).toHaveBeenCalledTimes(1)
  } finally {
    clone.mockRestore()
  }

  expect(compile).toHaveBeenCalledTimes(1)

  const timings: Record<string, number> = {}

  const measure = (name: string, action: () => unknown) => {
    const start = performance.now()
    const value = action()

    timings[name] = performance.now() - start

    return value
  }

  const baseline = measure('baselineEncodeMs', () =>
    JSON.stringify(fixture.prepared.design)
  ) as string

  measure('baselineParseAndAdmissionMs', () =>
    admitPreparedDesign(JSON.parse(baseline))
  )
  const compact = measure('projectionAndEncodeMs', () =>
    JSON.stringify(deliverPreparedDesign(canonical))
  ) as string

  measure('compactParseAndAdmissionMs', () =>
    admitPreparedDesignDelivery(JSON.parse(compact))
  )
  // Timing is diagnostic; exact bytes, topology identity and work counts are the oracles.
  console.info(
    JSON.stringify({
      measurement: 'prepared-delivery',
      baselineBytes: fixture.source.preparedBytes,
      deliveredBytes: bytes,
      compileCalls: compile.mock.calls.length,
      ...timings
    })
  )
})

const mixedDraft = {
  type: 'group',
  name: 'Mixed content',
  sharedFills: { paint: '#123456' },
  children: [
    {
      type: 'rect',
      key: 'rectangle',
      name: 'Rectangle',
      width: 20,
      height: 30,
      fill: { shared: 'paint' }
    },
    {
      type: 'oval',
      key: 'oval',
      name: 'Oval',
      x: 30,
      width: 20,
      height: 30,
      fill: { shared: 'paint' }
    },
    {
      type: 'frame',
      key: 'frame',
      name: 'Frame',
      x: 60,
      width: 200,
      height: 200,
      children: [
        {
          type: 'text',
          key: 'text',
          name: 'Text',
          text: 'Editable text',
          width: 180,
          height: 30
        },
        {
          type: 'vector',
          key: 'curve',
          name: 'Curve',
          y: 40,
          width: 100,
          height: 100,
          fill: '#778899',
          rings: [
            [
              { x: 0, y: 50, outControl: { x: 0, y: 0 } },
              { x: 100, y: 50, inControl: { x: 100, y: 0 } },
              { x: 50, y: 100 }
            ],
            [
              { x: 40, y: 60 },
              { x: 50, y: 80 },
              { x: 60, y: 60 }
            ]
          ]
        }
      ]
    }
  ]
}

it('preserves all supported descriptor kinds and shared references without recompiling topology', () => {
  const { sharedFillIds: _shared, ...canonical } = prepareDesign(
    mixedDraft,
    'mixed'
  )
  const unchanged = JSON.stringify(canonical)
  const wire = deliverPreparedDesign(canonical)

  expect(admitPreparedDesignDelivery(JSON.parse(JSON.stringify(wire)))).toEqual(
    canonical
  )
  const shape = canonical.entries[1].descriptor

  expect(canonical.entries[2].descriptor.fills).toEqual([
    (shape.fills[0] as { id: string }).id
  ])
  const curve = canonical.entries.at(-1)?.descriptor

  for (const field of ['points', 'segments', 'networks']) {
    const original = curve?.[field] as Record<string, Record<string, unknown>>
    const delivered = wire.entries.at(-1)?.descriptor[field] as Record<
      string,
      Record<string, unknown>
    >

    expect(Object.keys(delivered)).toEqual(Object.keys(original))
    for (const [key, value] of Object.entries(original)) {
      const { id, ...retained } = value

      expect(id).toBe(key)
      expect(delivered[key]).toEqual(retained)
      expect(delivered[key]).not.toHaveProperty('id')
      for (const name of Object.keys(retained)) {
        expect(delivered[key][name]).toBe(retained[name])
      }
    }
  }

  expect(JSON.stringify(canonical)).toBe(unchanged)
})

it('shares property layouts across preparation and admission but derives IDs for each element', () => {
  const layout = vi.spyOn(prepared, 'preparedPropertyLayout')

  try {
    const { sharedFillIds: _shared, ...source } = prepareDesign(
      mixedDraft,
      'layouts'
    )
    const expected = source.entries.map(({ descriptor }) => descriptor.type)

    expect(layout.mock.calls.flat()).toEqual(expected)
    const layouts = layout.mock.results.map((result) => result.value)

    layout.mockClear()
    const admitted = admitPreparedDesignDelivery(deliverPreparedDesign(source))

    expect(layout.mock.calls.flat()).toEqual(expected)
    for (const [index, { descriptor }] of admitted.entries.entries()) {
      const current = layout.mock.results[index].value

      expect(current).toBe(layouts[index])
      expect(Object.keys(descriptor.props)).toEqual(current.names)
      for (const name of current.names) {
        expect(descriptor.props[name]).toBe(`${descriptor.id}-${name}`)
      }
    }
  } finally {
    layout.mockRestore()
  }
})

it('keeps the restored geometry isolated without deep copying rebuilt identity maps', () => {
  const { sharedFillIds: _shared, ...source } = prepareDesign(
    mixedDraft,
    'owned'
  )
  const wire = deliverPreparedDesign(source)
  const clone = vi.spyOn(globalThis, 'structuredClone')
  let admitted: PreparedDesign
  let inputs: unknown[]

  try {
    admitted = admitPreparedDesignDelivery(wire)
    inputs = clone.mock.calls.map(([input]) => input)
  } finally {
    clone.mockRestore()
  }

  // Both directions must be independent, including nested network arrays,
  // materials, empty child lists, text findings and the next admission.
  const objects = (value: unknown, seen = new Set<object>()) => {
    if (value && typeof value === 'object' && !seen.has(value)) {
      seen.add(value)
      for (const child of Object.values(value)) {
        objects(child, seen)
      }
    }

    return seen
  }

  const borrowed = objects(wire)
  const owned = objects(admitted)

  expect(admitted).toEqual(source)
  expect([...owned].some((item) => borrowed.has(item))).toBe(false)
  const next = admitPreparedDesignDelivery(wire)

  expect(next).toEqual(source)
  expect([...objects(next)].some((item) => owned.has(item))).toBe(false)
  // Identity maps are built here. Only data still owned by the sender
  // should cross the deep-copy boundary.
  const copied = [...objects(inputs)]

  expect(copied.some((item) => Object.hasOwn(item, 'segments'))).toBe(false)
  expect(copied.some((item) => Object.hasOwn(item, 'keyToId'))).toBe(false)
})

it('rejects inconsistent canonical identity maps before projection can conceal them', () => {
  const source = structuredClone(fixture.prepared.design) as PreparedDesign
  const properties = source.entries[0].descriptor.props

  properties.position = 'foreign-property'
  expect(() => deliverPreparedDesign(source)).toThrow(/identity/)
  const invalid = { ...fixture.prepared.design, keyToId: {} }

  expect(() => deliverPreparedDesign(invalid)).toThrow(/identity/)
})

it.each([
  [
    'superseded compact wire',
    (wire: Record<string, unknown>) => {
      wire.version = 2
    }
  ],
  ...(['points', 'segments', 'networks'] as const).map(
    (field) =>
      [
        `redundant ${field} identity`,
        (wire: PreparedDesignDelivery) => {
          const records = wire.entries[1].descriptor[field] as Record<
            string,
            Record<string, unknown>
          >
          const [key, value] = Object.entries(records)[0]

          value.id = key
        }
      ] as const
  ),
  [
    'old wire',
    (wire: Record<string, unknown>) =>
      Object.assign(wire, fixture.prepared.design)
  ],
  [
    'missing property',
    (wire: PreparedDesignDelivery) =>
      (wire.entries[0].descriptor.props as string[]).pop()
  ],
  [
    'duplicate property',
    (wire: PreparedDesignDelivery) =>
      (wire.entries[0].descriptor.props as string[]).push('position')
  ],
  [
    'foreign property',
    (wire: PreparedDesignDelivery) =>
      (wire.entries[0].descriptor.props as string[]).push('foreign')
  ],
  [
    'duplicate key',
    (wire: PreparedDesignDelivery) =>
      Object.assign(wire.entries[1], { key: wire.entries[0].key })
  ],
  [
    'duplicate ID',
    (wire: PreparedDesignDelivery) =>
      Object.assign(wire.entries[1].descriptor, { id: wire.rootId })
  ],
  [
    'foreign parent',
    (wire: PreparedDesignDelivery) =>
      Object.assign(wire.entries[1], { parentId: 'foreign' })
  ],
  [
    'foreign fill',
    (wire: PreparedDesignDelivery) =>
      Object.assign(wire.entries[1].descriptor, { fills: ['foreign'] })
  ],
  [
    'foreign topology',
    (wire: PreparedDesignDelivery) => {
      const segments = wire.entries[1].descriptor.segments as Record<
        string,
        { startId: string }
      >

      Object.values(segments)[0].startId = 'foreign'
    }
  ],
  ...(['points', 'segments', 'networks'] as const).map(
    (field) =>
      [
        `missing ${field} record`,
        (wire: PreparedDesignDelivery) => {
          const records = wire.entries[1].descriptor[field] as Record<
            string,
            unknown
          >

          Reflect.deleteProperty(records, Object.keys(records)[0])
        }
      ] as const
  ),
  [
    'duplicate network reference',
    (wire: PreparedDesignDelivery) => {
      const records = wire.entries[1].descriptor.networks as Record<
        string,
        { pointIds: string[] }
      >
      const network = Object.values(records)[0]

      network.pointIds[1] = network.pointIds[0]
    }
  ],
  [
    'injected key map',
    (wire: Record<string, unknown>) => {
      wire.keyToId = {}
    }
  ]
] as const)(
  'rejects %s at browser admission before any mutation',
  async (_name, corrupt) => {
    vi.stubGlobal('window', {})
    try {
      const { createPreparedDesignAction } =
        await import('../../src/ai/design-actions')
      const create = vi.fn()
      const action = createPreparedDesignAction({
        getWorkspaceId: () => 'workspace',

        getElementType: () => undefined,

        getElementMetadata: () => undefined,

        isContainerType: () => true,

        isLocked: () => false,

        create,
        select: vi.fn()
      })
      const wire = JSON.parse(
        JSON.stringify(deliverPreparedDesign(fixture.prepared.design))
      )

      corrupt(wire)
      await expect(
        action.execute({ design: wire }, {
          signal: new AbortController().signal
        } as never)
      ).rejects.toThrow()
      expect(create).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  }
)

it.each(['points', 'segments', 'networks'])(
  'rejects conflicting %s identities before projection can conceal them',
  (field) => {
    const { sharedFillIds: _shared, ...source } = structuredClone(
      prepareDesign(mixedDraft, 'conflict')
    )
    const vector = source.entries.find((e) => e.descriptor.type === 'vector')

    if (!vector) {
      throw new Error('Missing vector fixture')
    }

    const records = vector.descriptor[field] as Record<string, { id: string }>

    Object.values(records)[0].id = 'foreign-identity'
    expect(() => deliverPreparedDesign(source)).toThrow(/identity/)
  }
)

it('visits each vector identity map once per projection and restoration without recompilation', () => {
  const { sharedFillIds: _shared, ...source } = structuredClone(
    prepareDesign(mixedDraft, 'visits')
  )
  const vector = source.entries.find(
    (entry) => entry.descriptor.type === 'vector'
  )

  if (!vector) {
    throw new Error('Missing vector fixture')
  }

  const projectVisits = vi.fn(Reflect.ownKeys)

  for (const field of ['points', 'segments', 'networks']) {
    vector.descriptor[field] = new Proxy(vector.descriptor[field] as object, {
      ownKeys: projectVisits
    })
  }

  const wire = deliverPreparedDesign(source)

  expect(projectVisits).toHaveBeenCalledTimes(3)
  const delivered = wire.entries.find(
    (entry) => entry.descriptor.type === 'vector'
  )

  if (!delivered) {
    throw new Error('Missing vector delivery')
  }

  const restoreVisits = vi.fn(Reflect.ownKeys)

  for (const field of ['points', 'segments', 'networks']) {
    delivered.descriptor[field] = new Proxy(
      delivered.descriptor[field] as object,
      { ownKeys: restoreVisits }
    )
  }

  admitPreparedDesignDelivery(wire)
  expect(restoreVisits).toHaveBeenCalledTimes(3)
  expect(projectVisits).toHaveBeenCalledTimes(3)
})

import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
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
import { actions } from './prepared-delivery-fixture'

const vectorDeliveryFixture = JSON.parse(
  readFileSync(
    new URL(
      './fixtures/recorded-101/vector-delivery-20261025.json',
      import.meta.url
    ),
    'utf8'
  )
) as {
  cases: {
    name: string
    source: { identity: string; inputBytes: number; canonicalSha256: string }
    input: { draft: unknown }
  }[]
}

const canonicalValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(canonicalValue)
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [
          key,
          canonicalValue((value as Record<string, unknown>)[key])
        ])
    )
  }

  return value
}

// Historical wire baseline exists only in this cost/equality oracle. Production
// accepts the single current version; it never executes this projection.
const capturedVectorBaseline = (design: PreparedDesign) => {
  const { keyToId: _keyToId, entries, ...rest } = design

  return {
    ...rest,
    version: 2,
    entries: entries.map((entry) => ({
      ...entry,
      descriptor: {
        ...entry.descriptor,
        props: Object.keys(entry.descriptor.props)
      }
    }))
  }
}

const admitCapturedVectorBaseline = (
  input: ReturnType<typeof capturedVectorBaseline>
) =>
  admitPreparedDesign({
    ...input,
    version: 1,
    keyToId: Object.fromEntries(
      input.entries.map((entry) => [entry.key, entry.descriptor.id])
    ),
    entries: input.entries.map((entry) => ({
      ...entry,
      descriptor: {
        ...entry.descriptor,
        props: Object.fromEntries(
          entry.descriptor.props.map((name) => [
            name,
            `${entry.descriptor.id}-${name}`
          ])
        )
      }
    }))
  })

const measureVectorDelivery = <T>(
  project: () => T,
  admit: (wire: T) => unknown
) => {
  const rows: {
    packMs: number
    encodeMs: number
    parseMs: number
    restoreAndAdmissionMs: number
  }[] = []

  for (let iteration = 0; iteration < 4; iteration++) {
    const start = performance.now()
    const projected = project()
    const packed = performance.now()
    const encoded = JSON.stringify(projected)
    const serialized = performance.now()
    const parsed = JSON.parse(encoded)
    const decoded = performance.now()

    admit(parsed)
    const end = performance.now()

    if (iteration) {
      rows.push({
        packMs: packed - start,
        encodeMs: serialized - packed,
        parseMs: decoded - serialized,
        restoreAndAdmissionMs: end - decoded
      })
    }
  }

  return Object.fromEntries(
    Object.keys(rows[0]).map((key) => [
      key,
      rows.map((row) => row[key as keyof typeof row]).sort((a, b) => a - b)[1]
    ])
  )
}

describe.each(vectorDeliveryFixture.cases)(
  'recorded vector delivery - $name',
  (saved) => {
    let compilations = 0
    let owner: ReturnType<typeof createLocalDesignTools>
    let source: PreparedDesign
    let receipt: { artifactId: string }

    beforeAll(async () => {
      const compile: typeof prepareDesignAsync = (
        signal,
        input,
        _identity,
        ...rest
      ) => {
        compilations++

        return prepareDesignAsync(signal, input, saved.source.identity, ...rest)
      }

      const session = createDesignPreparationSession(prepareDesign, compile)

      owner = createLocalDesignTools(actions, session)
      receipt = JSON.parse(
        await owner.call(
          'prepare_design',
          { draft: saved.input.draft },
          new AbortController().signal
        )
      )
      source = session.resolve(receipt.artifactId)
      expect(compilations).toBe(1)
    })
    it('omits repeated vector IDs without changing canonical values or compile work', () => {
      expect(
        createHash('sha256')
          .update(JSON.stringify(canonicalValue(source)))
          .digest('hex')
      ).toBe(saved.source.canonicalSha256)
      const batch = {
        batchId: 'apply',
        actions: [
          {
            id: 'apply',
            name: AiActionNames.APPLY_PREPARED_DESIGN,
            arguments: { artifactId: receipt.artifactId },
            summary: 'Apply retained vectors'
          }
        ]
      }
      const delivered = owner.resolveBatch(batch).actions[0].arguments as {
        design: PreparedDesignDelivery
      }
      const encoded = JSON.stringify(delivered)

      expect(admitPreparedDesignDelivery(JSON.parse(encoded).design)).toEqual(
        JSON.parse(JSON.stringify(source))
      )
      expect(compilations).toBe(1)
      // Compare the same current action envelope, not a historical selector's bytes.
      const baseline = { ...delivered, design: capturedVectorBaseline(source) }

      expect(delivered).not.toHaveProperty('response')
      expect(Buffer.byteLength(encoded)).toBeLessThanOrEqual(
        Buffer.byteLength(JSON.stringify(baseline)) * 0.86
      )
      expect(admitCapturedVectorBaseline(baseline.design)).toEqual(
        JSON.parse(JSON.stringify(source))
      )
    })
    it.each(['baseline', 'compact'] as const)(
      'measures unchanged pack, encode, parse and admission work - %s',
      (representation) => {
        const measurements =
          representation === 'baseline'
            ? measureVectorDelivery(
                () => capturedVectorBaseline(source),
                admitCapturedVectorBaseline
              )
            : measureVectorDelivery(
                () => deliverPreparedDesign(source),
                admitPreparedDesignDelivery
              )

        expect(compilations).toBe(1)
        console.info(
          JSON.stringify({
            measurement: 'vector-delivery',
            case: saved.name,
            representation,
            ...measurements
          })
        )
      }
    )
  }
)

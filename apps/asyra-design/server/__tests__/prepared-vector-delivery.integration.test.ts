import { describe, expect, it } from 'vitest'
import {
  deliverPreparedDesign,
  type PreparedDesignDelivery
} from '../../src/ai/prepared-design'
import { AiActionNames } from '../../src/constants/ai-actions'
import { createHash } from 'node:crypto'
import {
  admitCapturedVectorBaseline,
  capturedVectorBaseline,
  prepareRecordedVector,
  vectorDeliveryFixture
} from './prepared-vector-fixture'
import { admitPreparedDesignDelivery } from '../../src/ai/prepared-design-admission'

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

describe.each(vectorDeliveryFixture.cases)(
  'recorded vector delivery - $name',
  (saved) => {
    it('omits repeated vector IDs without changing canonical values or compile work', async () => {
      const fixture = await prepareRecordedVector(saved)
      const { owner, receipt, source } = fixture

      expect(fixture.compilations).toBe(1)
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

      const expected = JSON.parse(JSON.stringify(source))

      expect(admitPreparedDesignDelivery(JSON.parse(encoded).design)).toEqual(
        expected
      )
      expect(fixture.compilations).toBe(1)
      // Compare the same current action envelope, not a historical selector's bytes.
      const baseline = { ...delivered, design: capturedVectorBaseline(source) }

      expect(delivered).not.toHaveProperty('response')
      expect(Buffer.byteLength(encoded)).toBeLessThanOrEqual(
        Buffer.byteLength(JSON.stringify(baseline)) * 0.86
      )
      expect(admitCapturedVectorBaseline(baseline.design)).toEqual(expected)

      // Exercise both wire paths again without depending on a timing sample.
      const repeated = JSON.stringify(deliverPreparedDesign(source))
      const captured = JSON.stringify(capturedVectorBaseline(source))

      expect(admitPreparedDesignDelivery(JSON.parse(repeated))).toEqual(
        expected
      )
      expect(admitCapturedVectorBaseline(JSON.parse(captured))).toEqual(
        expected
      )
      expect(fixture.compilations).toBe(1)
    })
  }
)

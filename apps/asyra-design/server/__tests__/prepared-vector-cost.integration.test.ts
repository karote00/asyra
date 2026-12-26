import { beforeAll, describe, expect, it } from 'vitest'
import { deliverPreparedDesign } from '../../src/ai/prepared-design'
import {
  admitCapturedVectorBaseline,
  capturedVectorBaseline,
  prepareRecordedVector,
  vectorDeliveryFixture
} from './prepared-vector-fixture'
import { admitPreparedDesignDelivery } from '../../src/ai/prepared-design-admission'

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
    let fixture: Awaited<ReturnType<typeof prepareRecordedVector>>

    beforeAll(async () => {
      fixture = await prepareRecordedVector(saved)
      expect(fixture.compilations).toBe(1)
    })

    it.each(['baseline', 'compact'] as const)(
      'measures unchanged pack, encode, parse and admission work - %s',
      (representation) => {
        const { source } = fixture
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

        expect(fixture.compilations).toBe(1)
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

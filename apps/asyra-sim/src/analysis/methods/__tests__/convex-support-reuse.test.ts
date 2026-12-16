import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { supportBaseline, supportCases } from './convex-support-reuse-fixture'

function digest(value: unknown): string {
  // Preserve every binary64 bit, including signed zero, rather than rounded JSON numbers.
  return createHash('sha256')
    .update(
      JSON.stringify(value, (_, item: unknown) => {
        if (typeof item !== 'number') {
          return item
        }

        const bytes = Buffer.alloc(8)

        bytes.writeDoubleBE(item)

        return bytes.toString('hex')
      })
    )
    .digest('hex')
}

interface Counts {
  rotate: number
  dot: number
  norm: number
}

async function observedQuery(
  inspect: (name: keyof Counts, counts: Counts) => void = () => undefined
) {
  const counts: Counts = { rotate: 0, dot: 0, norm: 0 }

  vi.resetModules()
  vi.doMock('../../../domain/kinematic-algebra', async () => {
    const actual = await vi.importActual<
      typeof import('../../../domain/kinematic-algebra')
    >('../../../domain/kinematic-algebra')

    return {
      ...actual,
      poseOperations: ((
        algebra: Parameters<typeof actual.poseOperations>[0]
      ) => {
        const operations = actual.poseOperations(algebra)
        const { rotate, dot, norm } = operations

        operations.rotate = (...args) => {
          counts.rotate++
          inspect('rotate', counts)

          return rotate(...args)
        }

        operations.dot = (...args) => {
          counts.dot++
          inspect('dot', counts)

          return dot(...args)
        }

        operations.norm = (...args) => {
          counts.norm++
          inspect('norm', counts)

          return norm(...args)
        }

        return operations
      }) as typeof actual.poseOperations
    }
  })

  return { counts, query: (await import('../convex-query')).convexDistance }
}

afterEach(() => {
  vi.doUnmock('../../../domain/kinematic-algebra')
  vi.resetModules()
})

describe('iteration-local convex support reuse', () => {
  it('recomputes on every query and after source or pose replacement', async () => {
    const { counts, query } = await observedQuery()
    const inputs = supportCases()

    for (const index of [2, 2, 8, 2, 4, 4]) {
      const input = inputs[index]

      counts.rotate = counts.dot = counts.norm = 0
      expect(
        digest(query(input.a, input.b, input.tolerance, input.iterations))
      ).toBe(supportBaseline[index][1])
      expect(counts).toEqual({
        rotate: index === 4 ? 20 : 18,
        dot: 23,
        norm: 13
      })
    }

    // Reuse the exact shape identity with changed geometry: no identity cache.
    const input = inputs[0]

    input.a.geometry = { kind: 'sphere', radius: 0.2 }
    counts.rotate = counts.dot = counts.norm = 0
    const changed = query(input.a, input.b, input.tolerance, input.iterations)
    const changedCounts = { ...counts }

    expect(digest(changed)).not.toBe(supportBaseline[0][1])
    counts.rotate = counts.dot = counts.norm = 0
    expect(
      query({ ...input.a }, { ...input.b }, input.tolerance, input.iterations)
    ).toEqual(changed)
    expect(counts).toEqual(changedCounts)
    expect(counts.rotate).toBeGreaterThan(0)
  })
  it('does not retain a partial record after a synchronous arithmetic failure', async () => {
    const sentinel = new Error('test-owned arithmetic interruption')

    for (let stop = 1; stop <= 8; stop++) {
      let armed = true
      const { counts, query } = await observedQuery((name, current) => {
        if (armed && name === 'rotate' && current.rotate === stop) {
          throw sentinel
        }
      })
      const input = supportCases()[0]

      expect(() =>
        query(input.a, input.b, input.tolerance, input.iterations)
      ).toThrow(sentinel)
      armed = false
      counts.rotate = counts.dot = counts.norm = 0
      expect(
        digest(query(input.a, input.b, input.tolerance, input.iterations))
      ).toBe(supportBaseline[0][1])
      expect(counts).toEqual({ rotate: 8, dot: 8, norm: 4 })
    }
  })
  it('isolates a reentrant invocation from the interrupted outer arithmetic', async () => {
    let nested = false
    let nestedDigest: string | undefined
    const input = supportCases()[0]
    const observed = await observedQuery((name) => {
      if (name !== 'rotate' || nested) {
        return
      }

      nested = true
      nestedDigest = digest(
        observed.query(input.a, input.b, input.tolerance, input.iterations)
      )
    })

    expect(
      digest(
        observed.query(input.a, input.b, input.tolerance, input.iterations)
      )
    ).toBe(supportBaseline[0][1])
    expect(nestedDigest).toBe(supportBaseline[0][1])
    expect(observed.counts).toEqual({ rotate: 16, dot: 16, norm: 8 })
  })
  it('preserves frozen bitwise evidence and removes only repeated directional arithmetic', async () => {
    const { counts, query } = await observedQuery()
    const rows = supportCases().map((test) => {
      counts.rotate = counts.dot = counts.norm = 0
      const evidence = query(test.a, test.b, test.tolerance, test.iterations)

      return {
        name: test.name,
        digest: digest(evidence),
        counts: { ...counts }
      }
    })

    expect(rows.map(({ name, digest }) => ({ name, digest }))).toEqual(
      supportBaseline.map(([name, digest]) => ({ name, digest }))
    )
    expect(rows.map(({ counts }) => counts)).toEqual(
      supportBaseline.map(
        ([, , rotate, dot, norm, continued, triangles, radial]) => ({
          rotate: rotate - 2 * continued,
          dot: dot - 3 * triangles * continued,
          norm: norm - radial * continued
        })
      )
    )
  })
})

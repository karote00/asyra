import { expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { taipei101, danjiangBridge } from '../landmarks.js'

// The authored data stays untouched. Quantize only the audit encoding to
// one nanometre for metre values to absorb platform-specific trig rounding.
const transformDigest = (data: unknown) => {
  const encoded = JSON.stringify(data, (_key, value: unknown) => {
    if (typeof value !== 'number') {
      return value
    }

    if (!Number.isFinite(value)) {
      throw new Error('Non-finite authored value')
    }

    return Number(value.toFixed(9))
  })

  return createHash('sha256').update(encoded).digest('hex')
}

it('ignores last-bit trigonometric noise but detects small changes to authored values', () => {
  const digest = transformDigest([1, 0, 0])

  expect(transformDigest([1 + Number.EPSILON, 0, 0])).toBe(digest)
  expect(transformDigest([1 + 1e-8, 0, 0])).not.toBe(digest)
  expect(() => transformDigest([NaN])).toThrow('Non-finite')
})

it.each([
  ['taipei', taipei101, 9125],
  ['bridge', danjiangBridge, 6921]
] as const)('audits every authored %s transform', (name, generate, count) => {
  const members = generate()

  expect(members).toHaveLength(count)
  expect(
    members.every(
      (m) => m.scale.every((v) => v === 1) && !Object.hasOwn(m, 'deformation')
    )
  ).toBe(true)
  const authored = members.map(
    ({ name, role, geometry, position, rotation, fill }) => ({
      name,
      role,
      geometry,
      position,
      rotation,
      fill
    })
  )

  expect(transformDigest(authored)).toBe(
    name === 'taipei'
      ? 'd469babbf253f9a7718b0bd69864511bbe2a1b4ba02c96670179b314cc414eb5'
      : '412dfffd47e7d20e2fc18c6fb610b0b847416e1220bf53eccb3138768244c463'
  )
})

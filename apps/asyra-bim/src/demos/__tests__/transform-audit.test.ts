import { expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { taipei101, danjiangBridge } from '../landmarks.js'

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

  expect(
    createHash('sha256').update(JSON.stringify(authored)).digest('hex')
  ).toBe(
    name === 'taipei'
      ? '038ea4db8539a5af14225fe1f87420d886beee3e4042e53cc8817b13f957b0b5'
      : '1b8780e70b38fff1ba0664e2047ad41029a30521a7dfc795da896495f4cee184'
  )
})

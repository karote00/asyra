// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { deliveryCatalog } from './delivery-catalog'

it('enumerates once per host revision and discards removed registrations', () => {
  const host = {
    revision: 0,
    definitions: vi.fn(() => [{ registeredName: 'first' }])
  }
  const read = deliveryCatalog(host)

  expect(host.definitions).not.toHaveBeenCalled()
  const first = read().definitions[0]

  expect(read().byName.get('first')).toBe(first)
  expect(host.definitions).toHaveBeenCalledTimes(1)
  const separate = deliveryCatalog({
    revision: 0,

    definitions: () => []
  })

  expect(separate().byName.has('first')).toBe(false)
  host.revision++
  host.definitions.mockReturnValue([{ registeredName: 'second' }])
  expect(read().byName.has('first')).toBe(false)
  expect(read().definitions.map((item) => item.registeredName)).toEqual([
    'second'
  ])
  expect(host.definitions).toHaveBeenCalledTimes(2)
})

it('rejects ambiguous registrations before a lookup can hide one', () => {
  const item = { registeredName: 'duplicate' }
  const read = deliveryCatalog({
    revision: 0,

    definitions: () => [item, item]
  })

  expect(read).toThrow('Duplicate registration')
})

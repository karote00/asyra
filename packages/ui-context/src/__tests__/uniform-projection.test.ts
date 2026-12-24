// @vitest-environment node
import { expect, it, vi } from 'vitest'
import {
  SCENE_TREE_ACTIONS as Actions,
  type ComputedAttrs,
  type UpdateElementBatchChange
} from '@asyra/utils'
import { UIContext } from '../ui-context.js'

function fixture() {
  const ui = new UIContext()
  const direct = vi.fn(() => 5)
  const related = vi.fn(() => 9)
  const events: string[] = []
  const details = vi.fn()

  function batch(ids: string[], keys: string[]): UpdateElementBatchChange[] {
    return ids.map((id) => ({
      id,
      eventName: 'batch',
      action: Actions.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,

      get changes() {
        details()

        return keys.map((key) => ({
          key,
          owner: 'computed' as const,
          before: 0,
          after: 1
        }))
      }
    }))
  }

  for (const [key, compute] of [
    ['temperature', direct],
    ['summary', related]
  ] as const) {
    ui.registerProperty(key, {
      defaultValue: 0,
      aggregate: true,
      triggers: { action: Actions.UPDATE_ELEMENT_COMPUTED_DATA, key },
      compute
    })
  }

  const projection = ui.createComputedProjection({
    resolve: (id) => ({ id }) as ComputedAttrs,

    project(id, value, track) {
      if (id === 'sensor') {
        for (const source of ['sensor', 'remote']) {
          track(source, (key) => {
            events.push(source + '-' + key)

            return key === 'weight' ? ['summary'] : undefined
          })
        }
      }

      return value
    }
  })

  projection.select(new Set(['sensor', 'local']))

  return { projection, batch, direct, related, details, events }
}

it('uses uniform fields without materializing row changes for direct and derived dependencies', () => {
  const { projection, batch, direct, related, details, events } = fixture()
  const fields = ['temperature', 'weight', 'extra']

  projection.invalidateUpdateBatch(
    batch(['local', 'sensor', 'outside', 'remote'], fields),
    fields
  )
  expect(events).toEqual([
    'sensor-temperature',
    'sensor-weight',
    'sensor-extra',
    'remote-temperature',
    'remote-weight',
    'remote-extra'
  ])
  expect(direct).not.toHaveBeenCalled()
  expect(related).not.toHaveBeenCalled()
  projection.flush()
  expect(direct).toHaveBeenCalledTimes(1)
  expect(related).toHaveBeenCalledTimes(1)
  expect(details).not.toHaveBeenCalled()
})

it('retains only the union until flush and follows changed order, keys, membership and disposal', () => {
  const { projection, batch, direct, related, details, events } = fixture()
  const keys = ['temperature']
  const rows = batch(['outside', 'remote'], keys)

  projection.invalidateUpdateBatch(rows, keys)
  projection.flush()
  expect(direct).not.toHaveBeenCalled()
  expect(related).not.toHaveBeenCalled()

  const next = ['weight']
  const inputs = batch(['remote', 'sensor'], next)

  projection.invalidateUpdateBatch(inputs, next)
  projection.invalidateUpdateBatch(inputs.reverse(), next)
  projection.invalidateUpdateBatch(batch(['local'], keys), keys)
  projection.flush()
  expect(events).toEqual([
    'remote-temperature',
    'remote-weight',
    'sensor-weight',
    'sensor-weight',
    'remote-weight'
  ])
  expect(direct).toHaveBeenCalledTimes(1)
  expect(related).toHaveBeenCalledTimes(1)
  projection.select(new Set(['outside']))
  projection.invalidateUpdateBatch(inputs, next)
  projection.flush()
  expect(related).toHaveBeenCalledTimes(1)
  projection.dispose()
  projection.invalidateUpdateBatch(rows, keys)
  projection.flush()
  expect(direct).toHaveBeenCalledTimes(1)
  expect(events).toHaveLength(5)
  expect(details).not.toHaveBeenCalled()
})

it('resolves expansion policy once per binding and keeps direct membership independent of caller edits', () => {
  const ui = new UIContext()
  const read = vi.fn(() => undefined)
  const resolve = vi.fn((id: string) => ({ id }) as ComputedAttrs)
  const compute = vi.fn(() => 1)

  ui.registerProperty('value', {
    defaultValue: 0,
    aggregate: true,
    triggers: { action: Actions.UPDATE_ELEMENT_COMPUTED_DATA, key: 'value' },
    compute
  })
  const projection = ui.createComputedProjection({
    resolve,

    get children() {
      return read()
    }
  })
  const ids = new Set(['first', 'second', 'third'])

  projection.select(ids)
  expect(read).toHaveBeenCalledTimes(1)
  expect(resolve.mock.calls.flat()).toEqual([...ids])
  ids.delete('first')

  const notify = () => {
    projection.invalidateUpdateBatch(
      [
        {
          id: 'first',
          changes: [{ owner: 'computed', key: 'value', before: 0, after: 1 }],
          eventName: 'batch',
          action: Actions.UPDATE_ELEMENT_COMPUTED_DATA_BATCH
        }
      ],
      ['value']
    )
    projection.flush()
  }

  compute.mockClear()
  notify()
  expect(compute).toHaveBeenCalledTimes(1)
  projection.refresh()
  expect(read).toHaveBeenCalledTimes(2)
  compute.mockClear()
  notify()
  expect(compute).not.toHaveBeenCalled()
  projection.dispose()
  expect([...ids]).toEqual(['second', 'third'])
})

it('resolves each derived route once per stable slot and still delivers each new field in order', () => {
  const { projection, batch, events, details } = fixture()
  const derived = (projection as unknown as { derived: Map<string, unknown> })
    .derived
  const lookup = vi.spyOn(derived, 'get')
  const inputs = batch(['local', 'remote', 'outside', 'sensor'], ['load'])

  projection.invalidateUpdateBatch(inputs, ['load'])
  expect(lookup).toHaveBeenCalledTimes(4)
  lookup.mockClear()
  projection.invalidateUpdateBatch(inputs, ['mass', 'weight'])
  expect.soft(lookup).not.toHaveBeenCalled()
  expect(events).toEqual([
    'remote-load',
    'sensor-load',
    'remote-mass',
    'remote-weight',
    'sensor-mass',
    'sensor-weight'
  ])
  events.length = 0
  inputs[0] = batch(['remote'], ['height'])[0]
  lookup.mockClear()
  projection.invalidateUpdateBatch(inputs, ['height'])
  expect.soft(lookup).toHaveBeenCalledTimes(1)
  expect(events).toEqual(['remote-height', 'remote-height', 'sensor-height'])
  events.length = 0
  projection.invalidateUpdateBatch(inputs.reverse(), ['temperature'])
  expect(events).toEqual([
    'sensor-temperature',
    'remote-temperature',
    'remote-temperature'
  ])
  events.length = 0
  projection.select(new Set(['local']))
  projection.invalidateUpdateBatch(inputs, ['weight'])
  expect(events).toEqual([])
  projection.select(new Set(['sensor']))
  lookup.mockClear()
  projection.invalidateUpdateBatch(inputs, ['weight'])
  expect(lookup).toHaveBeenCalledTimes(4)
  expect(events).toEqual(['sensor-weight', 'remote-weight', 'remote-weight'])
  expect(details).not.toHaveBeenCalled()
  projection.dispose()
  events.length = 0
  projection.invalidateUpdateBatch(inputs, ['load'])
  expect(events).toEqual([])
})

it('retires a missing route when the current input registers another dependency', () => {
  const ui = new UIContext()
  let register: (() => void) | undefined
  const invalidate = vi.fn(() => ['height'])
  const projection = ui.createComputedProjection({
    resolve: (id) => ({ id }) as ComputedAttrs,

    project(_id, value, track) {
      track('other', () => undefined)
      register = () => track('extra', invalidate)

      return value
    }
  })

  projection.select(new Set(['local']))
  const row = {
    id: 'extra',
    eventName: 'batch',
    action: Actions.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
    changes: []
  } as UpdateElementBatchChange

  projection.invalidateUpdateBatch([row], ['pressure'])
  expect(invalidate).not.toHaveBeenCalled()
  register?.()
  projection.invalidateUpdateBatch([row], ['pressure'])
  expect(invalidate).toHaveBeenCalledExactlyOnceWith('pressure')
  projection.dispose()
})

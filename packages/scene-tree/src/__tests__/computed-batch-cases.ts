import { expect, it, vi } from 'vitest'
import {
  subscribeToAppliedEventBatches,
  subscribeToEventBatches
} from '@asyra/reactive-events'
import { PropertyTypes, type ElementInstanceTypes } from '@asyra/utils'
import sceneTree from '../sceneTree.js'

export function registerComputedBatchCases(
  createElement: (id: string) => ElementInstanceTypes
) {
  it('uses the component getter for each field before applying either representation', () => {
    const a = createElement('read-a')
    const b = createElement('read-b')
    const read = b.computed.get.bind(b.computed)
    const calls: string[] = []

    b.computed.get = (key) => {
      calls.push(String(key))
      if (key === 'y') {
        throw new Error('Field refused by component')
      }

      return read(key)
    }

    const batch = {
      elementIds: ['read-a', 'read-b'],
      fields: [
        { key: 'x', values: new Float64Array([10, 12]) },
        { key: 'y', values: new Float64Array([11, 13]) }
      ]
    } as const

    try {
      for (const input of [
        batch,
        batch.elementIds.map((elementId) => ({
          elementId,
          values: { x: 10, y: 11 }
        }))
      ]) {
        calls.length = 0
        expect(() => sceneTree.updateLocalComputedData(input)).toThrow(
          'Field refused by component'
        )
        expect(calls).toEqual(['x', 'y'])
        expect(a.computed.get('x')).toBe(0)
        expect(read('x')).toBe(0)
      }
    } finally {
      b.computed.get = read
    }
  })

  it('keeps independent one and three field batches sparse and honors custom setters', () => {
    const target = createElement('multi-field')
    const write = vi.spyOn(target.computed, 'set')
    const elementIds = ['multi-field']

    try {
      const fields = ['x', 'y', 'width'].map((key, i) => ({
        key,
        values: new Float64Array([i + 1])
      }))

      sceneTree.updateLocalComputedData({
        elementIds,
        fields: fields.slice(0, 1)
      })
      sceneTree.updateLocalComputedData({ elementIds, fields })
      expect(write.mock.calls.map(([key]) => key)).toEqual(['x', 'y', 'width'])
      expect(target.computed.get('width')).toBe(3)
      expect(() =>
        sceneTree.updateLocalComputedData({
          elementIds,
          fields: fields.concat(fields[0])
        })
      ).toThrow()
    } finally {
      write.mockRestore()
    }
  })

  it('reads numeric origins from the live property slot without traversing target relations', () => {
    const node = createElement('origin')
    const lookup = vi.spyOn(sceneTree, 'getElementPropertyRelations')

    try {
      sceneTree.updateLocalComputedData([
        { elementId: 'origin', values: { x: 70, y: 90 } }
      ])
      const [x, y] = sceneTree.readElementPropertyValues(
        ['origin'],
        PropertyTypes.POSITION,
        ['x', 'y']
      )

      expect([x[0], y[0]]).toEqual([0, 0])
      expect(lookup).not.toHaveBeenCalled()
      expect(node.computed.get('x')).toBe(70)
      expect(() =>
        sceneTree.readElementPropertyValues(
          ['origin', 'missing'],
          PropertyTypes.POSITION,
          ['x', 'y']
        )
      ).toThrow()
    } finally {
      lookup.mockRestore()
    }
  })

  it('projects independent property pairs in order without constructing a per-property map', () => {
    const targets = [createElement('first'), createElement('second')]
    const ids = targets.map((t) => {
      const id = t.save().props?.[PropertyTypes.POSITION]

      if (!id) {
        throw new Error('Missing position owner')
      }

      return id
    })
    const changes = ids.flatMap((id, i) =>
      ['y', 'x'].map((key, j) => ({ id, key, before: 0, after: 20 + i + j }))
    )
    const writes = vi.spyOn(Map.prototype, 'set')
    let regrouped = 0

    try {
      sceneTree.projectLocalComputedDataFromChanges(changes)
      regrouped = writes.mock.calls.filter(([id]) => ids.includes(id)).length
    } finally {
      writes.mockRestore()
    }

    expect(targets.map((t) => t.computed.get('x'))).toEqual([21, 22])
    expect(regrouped).toBe(0)
  })

  it('reuses numeric targets across samples, preserving delivered fields and rejecting stale membership', () => {
    const targets = [createElement('first'), createElement('second')]
    const elementIds = targets.map((target) => target.get('id'))
    const x = new Float64Array([11, 12]),
      y = new Float64Array([15, 16])
    const batch = {
      elementIds,
      fields: [
        { key: 'x', values: x },
        { key: 'y', values: y }
      ]
    } as const
    const published: unknown[] = []
    const sub = subscribeToEventBatches((events) => published.push(events))
    const lookup = vi.spyOn(sceneTree, 'getElementById')
    const elements = sceneTree.getAllElements()

    try {
      sceneTree.updateLocalComputedData(batch)
      const snapshot = JSON.stringify(published[0])

      expect(published).toHaveLength(1)
      lookup.mockClear()
      for (let i = 0; i < 10; i++) {
        x[0]++
        x[1]++
        y[0]++
        y[1]++
        sceneTree.updateLocalComputedData(batch)
      }

      expect(lookup).not.toHaveBeenCalled()
      expect(published).toHaveLength(11)
      expect(JSON.stringify(published[0])).toBe(snapshot)
      expect(targets[1].computed.get('x')).toBe(22)
      sceneTree.updateLocalComputedData(batch)
      expect(published).toHaveLength(11)
      expect(lookup).not.toHaveBeenCalled()
      const resolve = vi.spyOn(elements, 'get')

      try {
        const reversed = {
          elementIds: [elementIds[1], elementIds[0]],
          fields: [
            { key: 'y', values: new Float64Array([202, 201]) },
            { key: 'x', values: new Float64Array([102, 101]) }
          ]
        } as const

        sceneTree.updateLocalComputedData(reversed)
        expect(published[11]).toMatchObject(
          reversed.elementIds.map((id, index) => ({
            payload: {
              id,
              changes: [
                { key: 'y', after: 202 - index },
                { key: 'x', after: 102 - index }
              ]
            }
          }))
        )
        sceneTree.updateLocalComputedData(batch)
        expect(resolve).not.toHaveBeenCalled()
        expect(JSON.stringify(published[0])).toBe(snapshot)
      } finally {
        resolve.mockRestore()
      }

      x[0] = 123
      expect(() =>
        sceneTree.updateLocalComputedData({
          ...batch,
          elementIds: [elementIds[0], elementIds[0]]
        })
      ).toThrow(/unique/)
      elements.delete(elementIds[1])
      expect(() => sceneTree.updateLocalComputedData(batch)).toThrow(
        /active element/
      )
      expect(targets[0].computed.get('x')).toBe(21)
    } finally {
      elements.set(elementIds[1], targets[1])
      lookup.mockRestore()
      sub.unsubscribe()
    }
  })

  it('rejects an invalid tail even when an earlier coordinate is unchanged', () => {
    const first = createElement('a'),
      second = createElement('b')
    const batch = {
      elementIds: [first.get('id'), second.get('id')],
      fields: [
        { key: 'x', values: new Float64Array([0, 6]) },
        { key: 'y', values: new Float64Array([2, NaN]) }
      ]
    } as const

    expect(() => sceneTree.updateLocalComputedData(batch)).toThrow(/finite/)
    expect(first.computed.get('y')).toBe(0)
    expect(second.computed.get('x')).toBe(0)
  })

  it('isolates a nested call during getter admission and hides the prepared writer', () => {
    const a = createElement('admit-a')
    const b = createElement('admit-b')
    const read = b.computed.get.bind(b.computed)

    const sample = (ids: string[], n: number) => ({
      elementIds: ids,
      fields: [
        { key: 'x', values: new Float64Array([n, n + 1]) },
        { key: 'y', values: new Float64Array([n + 2, n + 3]) }
      ]
    })

    let nested = false
    const writers: boolean[] = []
    const beforeImages: unknown[] = []
    const subscription = subscribeToAppliedEventBatches(
      (events) => {
        const view = sceneTree.getAppliedFieldBatch(events)

        if (view) {
          writers.push('apply' in view || 'reuse' in view)
        }

        const row = events[0] as { payload: { changes: { before: unknown }[] } }

        beforeImages.push(row.payload.changes[0].before)
      },
      { synchronous: true }
    )

    b.computed.get = (key) => {
      if (!nested) {
        nested = true
        sceneTree.updateLocalComputedData(sample(['admit-b', 'admit-a'], 30))
      }

      return read(key)
    }

    try {
      sceneTree.updateLocalComputedData(sample(['admit-a', 'admit-b'], 10))
      expect([a.computed.get('x'), read('x')]).toEqual([10, 11])
      expect(writers).toEqual([false])
      expect(beforeImages).toEqual([0, 31])
    } finally {
      b.computed.get = read
      subscription.unsubscribe()
    }
  })

  it('keeps listener options and delivery scope separate during nested samples', () => {
    const first = createElement('a'),
      second = createElement('b')
    const options = { source: 'outer', undoable: false }
    const elementIds = [first.get('id'), second.get('id')]

    const sample = (n: number) =>
      ({
        elementIds,
        fields: [
          { key: 'x', values: new Float64Array([n, n + 1]) },
          { key: 'y', values: new Float64Array([n + 2, n + 3]) }
        ]
      }) as const

    const delivered: object[] = []
    const contexts: unknown[] = []
    const observations: unknown[] = []
    const off = first.computed.on((change) => contexts.push(change.options))
    const release = subscribeToAppliedEventBatches(
      (events) => {
        const view = sceneTree.getAppliedFieldBatch(events)

        if (!view) {
          return
        }

        delivered.push(events)
        if (delivered.length === 1) {
          sceneTree.updateLocalComputedData(sample(20))
          observations.push(
            sceneTree.getAppliedFieldBatch(events) === view,
            view.after[0][0],
            first.computed.get('x')
          )
        }
      },
      { synchronous: true }
    )

    try {
      sceneTree.updateLocalComputedData(sample(10), options)
      expect(observations).toEqual([true, 10, 20])
      expect(contexts).toEqual([options, options, undefined, undefined])
      expect(delivered).toHaveLength(2)
      expect(
        delivered.map((events) => sceneTree.getAppliedFieldBatch(events))
      ).toEqual([undefined, undefined])
    } finally {
      release.unsubscribe()
      off()
    }
  })
}

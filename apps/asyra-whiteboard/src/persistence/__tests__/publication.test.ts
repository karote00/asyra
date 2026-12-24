import { describe, it, expect } from 'vitest'
import type { SharedPublication } from '@asyra/factory'
import { createSession } from '../../init/session'
import { DEFAULT_VALUES } from '../../domain/model'
import { documentPublication, publicationChanges } from '../publication'
describe('canonical journal replay', () => {
  it('retains only document delivery IDs when a slice also carries selection', async () => {
    const records: SharedPublication[] = []
    const session = createSession({ onPublication: (p) => records.push(p) })

    try {
      await session.start(document.createElement('div'))
      session.commands.create('note', { text: 'Keep' })
      const source = records.find((p) => documentPublication(p))
      const slice = source?.slices[0]
      const batch = slice?.batches[0]
      const entry = batch?.deliveries[0]

      if (!source || !slice || !batch || !entry) {
        throw new Error('Expected a document delivery for the new note')
      }

      const mixed = {
        ...slice,
        orderedIds: [...slice.orderedIds, 'local-selection'],
        batches: [
          ...slice.batches,
          {
            ...batch,
            batchId: 'selection-batch',
            channel: 'selection',
            deliveries: [
              {
                ...entry,
                deliveryId: 'local-selection',
                orderedIds: ['local-selection']
              }
            ]
          }
        ]
      }

      const documentOnly = documentPublication({ ...source, slices: [mixed] })

      expect(documentOnly?.slices[0]?.orderedIds).toEqual(slice.orderedIds)
      expect(documentOnly?.slices[0]?.batches).toEqual(slice.batches)
      expect(mixed.orderedIds).toContain('local-selection')
    } finally {
      await session.dispose()
    }
  })

  it('replays create, style, delete and Undo without generating local history or outbound echoes', async () => {
    const records: SharedPublication[] = []
    let session = createSession({
      onPublication: (p) => {
        const document = documentPublication(p)

        if (document) {
          records.push(document)
        }
      }
    })

    await session.start(document.createElement('div'))
    const initial = await session.core.save()
    const id = session.commands.create('note', { text: 'Saved note' })

    session.commands.update([id], { fill: '#abcdef' })
    session.commands.remove([id])
    await session.undo()
    expect(records).toHaveLength(4)
    await session.dispose()
    let echoes = 0

    session = createSession({
      document: initial,

      onPublication: () => echoes++
    })
    try {
      await session.start(document.createElement('div'))
      for (const record of records) {
        await session.core.applyRemoteCanonicalChangeSlices({
          origin: record.origin,
          slices: publicationChanges(record)
        })
      }

      expect(session.core.getElementComputedData(id)?.text).toBe('Saved note')
      expect(session.core.getElementComputedData(id)?.fill).toBe('#abcdef')
      expect(session.core.getUndoHistoryDepth()).toBe(0)
      expect(echoes).toBe(0)
    } finally {
      await session.dispose()
    }
  })
})

describe('hierarchy journal replay', () => {
  it('restores grouped nodes and bound arrow geometry without echo', async () => {
    const records: SharedPublication[] = []
    let session = createSession({
      onPublication: (p) => {
        const value = documentPublication(p)

        if (value) {
          records.push(value)
        }
      }
    })

    await session.start(globalThis.document.createElement('div'))
    const document = await session.core.save()
    const a = session.commands.create('note', { x: 100, y: 100 })
    const b = session.commands.create('note', { x: 350, y: 100 })
    const arrow = session.commands.create('arrow', {
      start: { targetId: a, u: 1, v: 0.5 },
      points: [
        { x: 0, y: 0 },
        { x: 900, y: 190 }
      ]
    })
    const group = session.commands.group([a, b])

    session.commands.move([{ id: group, x: 200, y: 200 }])
    await session.dispose()
    session = createSession({ document, records })
    try {
      await session.start(globalThis.document.createElement('div'))
      expect(session.projection.geometry.get(arrow)?.[0]).toEqual({
        x: 400,
        y: 290
      })
      expect(session.projection.worldNodes.get(a)?.x).toBe(200)
      expect(session.core.getUndoHistoryDepth()).toBe(0)
    } finally {
      await session.dispose()
    }
  })
})

it('rejects malformed remote channels and invalid board field writes before canonical application', async () => {
  const records: SharedPublication[] = []
  const session = createSession({
    onPublication: (p) => {
      const value = documentPublication(p)

      if (value) {
        records.push(value)
      }
    }
  })

  try {
    await session.start(document.createElement('div'))
    const id = session.commands.create('rectangle')

    session.commands.update([id], { width: 200 })
    const valid = records.at(-1)

    if (!valid) {
      throw new Error('Missing publication')
    }

    const malformed = structuredClone(valid)
    const batch = malformed.slices[0]?.batches[0]

    if (!batch) {
      throw new Error('Missing batch')
    }

    Object.assign(batch, { channel: 'unknown' })
    expect(() => publicationChanges(malformed)).toThrow()
    const invalid = structuredClone(valid)

    Object.assign(
      invalid.slices[0].batches[0].deliveries[0].payload as object,
      { after: -1 }
    )
    expect(() => publicationChanges(invalid)).toThrow()
    expect(session.projection.get(id)?.width).toBe(200)
  } finally {
    await session.dispose()
  }
})

it('replays grouped edits and result selection from the same outer transaction', async () => {
  const { createBoardController } = await import('../../controllers/board')
  const records: SharedPublication[] = []
  let session = createSession({
    onPublication: (value) => {
      const document = documentPublication(value)

      if (document) {
        records.push(document)
      }
    }
  })

  await session.start(document.createElement('div'))
  const initial = await session.core.save()
  const controller = createBoardController(session)
  const first = session.commands.create('note', { x: 350, y: 260 })
  const second = session.commands.create('note', { x: 650, y: 260 })

  controller.select([first, second])
  controller.group()
  controller.hover({ x: 400, y: 300 })
  await controller.begin({ x: 400, y: 300 })
  await controller.move({ x: 450, y: 350 })
  await controller.end({ x: 450, y: 350 })
  controller.duplicate()
  controller.ungroup()

  const values = () =>
    session.projection
      .getIds()
      .map((id) =>
        Object.fromEntries(
          Object.entries(session.projection.get(id) ?? {}).filter(
            ([key]) =>
              key === 'id' ||
              key === 'parentId' ||
              Object.hasOwn(DEFAULT_VALUES, key)
          )
        )
      )

  const expected = values()

  await controller.dispose()
  await session.dispose()
  session = createSession({ document: initial, records })
  try {
    await session.start(document.createElement('div'))
    expect(values()).toEqual(expected)
    expect(session.core.getUndoHistoryDepth()).toBe(0)
  } finally {
    await session.dispose()
  }
})

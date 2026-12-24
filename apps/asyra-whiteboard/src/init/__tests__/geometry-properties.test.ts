import { EventTypes } from '@asyra/reactive-events'
import { type SharedPublication } from '@asyra/factory'
import { SharedDataChannelNames } from '@asyra/utils'
import { expect, it, vi } from 'vitest'
import { PropertyTypes, type CoreRawData } from '@asyra/utils'
import { BOARD_PROPERTY, DEFAULT_VALUES } from '../../domain/model'
import { createSession } from '../session'
import { readPortableDocument } from '../../persistence/document'

function geometry(doc: CoreRawData, id: string) {
  const refs = doc.sceneTree.elements[id].props

  if (!refs) {
    throw new Error('Missing board property slots')
  }

  const board = doc.props[refs[BOARD_PROPERTY]]
  const position = doc.props[refs[PropertyTypes.POSITION]]
  const dimension = doc.props[refs[PropertyTypes.DIMENSION]]

  expect(position?.type).toBe(PropertyTypes.POSITION)
  expect(dimension?.type).toBe(PropertyTypes.DIMENSION)
  for (const field of ['x', 'y', 'rotation', 'width', 'height']) {
    expect(board).not.toHaveProperty(field)
  }

  return { board, position, dimension }
}

it.each(['rectangle', 'frame', 'arrow'] as const)(
  'routes %s geometry through the same Preset owners as Design',
  async (kind) => {
    const session = createSession()
    const { core, commands, projection } = session

    try {
      await session.start(document.createElement('div'))
      const id = commands.create(kind, {
        x: 90,
        y: 160,
        width: 150,
        height: 100
      })
      const { position, dimension } = geometry(await core.save(), id)

      expect(position).toMatchObject({ x: 90, y: 160, rotation: 0 })
      expect(dimension).toMatchObject({ width: 150, height: 100 })
      const targets = core.readElementPropertyTargets(
        [PropertyTypes.POSITION, PropertyTypes.DIMENSION].map(
          (propertyName) => ({ elementId: id, propertyName, path: [] })
        )
      )

      expect(targets[0].effective).toMatchObject({ x: 90, y: 160 })
      expect(targets[1].effective).toMatchObject({ width: 150, height: 100 })
      const depth = core.getUndoHistoryDepth()

      commands.preview([{ id, values: { x: 100, width: 174 } }])
      expect(projection.get(id)).toMatchObject({ x: 100, width: 174 })
      expect(geometry(await core.save(), id)).toMatchObject({
        position,
        dimension
      })
      commands.restorePreview([id])
      expect(projection.get(id)).toMatchObject({ x: 90, width: 150 })
      expect(core.getUndoHistoryDepth()).toBe(depth)
      commands.update([id], { x: 120, y: 140, width: 155, height: 91 })
      expect(projection.get(id)).toMatchObject({
        x: 120,
        y: 140,
        width: 155,
        height: 91
      })
      expect(geometry(await core.save(), id)).toMatchObject({
        position: { x: 120, y: 140 },
        dimension: { width: 155, height: 91 }
      })
      await session.undo()
      expect(projection.get(id)).toMatchObject({
        x: 90,
        y: 160,
        width: 150,
        height: 100
      })
      await session.redo()
      expect(projection.get(id)).toMatchObject({
        x: 120,
        y: 140,
        width: 155,
        height: 91
      })
    } finally {
      await session.dispose()
    }
  }
)

it('keeps input snapshots separate from transient Core presentation fields', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const id = session.commands.create('rectangle', { x: 10 })

    session.core.updateLocalComputedData([
      { elementId: id, values: { transientMarker: 456 } }
    ])
    const element = session.core
      .getPresetDependencies()
      .sceneTree.getElementById(id)

    if (!element) {
      throw new Error('Missing shape')
    }

    const read = vi.spyOn(element, 'getAllComputedData')
    const snapshot = session.projection.get(id)

    expect(read.mock.calls).toEqual([[Object.keys(DEFAULT_VALUES)]])
    expect(snapshot).not.toHaveProperty('transientMarker')
  } finally {
    vi.restoreAllMocks()
    await session.dispose()
  }
})

it('opens original board geometry without mutating its checkpoint and rejects duplicate owners', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const id = session.commands.create('note', { x: 12, y: 23, text: 'Saved' })
  const original = JSON.parse(JSON.stringify(await session.core.save()))

  await session.dispose()
  const refs = original.sceneTree.elements[id].props

  for (const key of ['position', 'dimension']) {
    Reflect.deleteProperty(original.props, refs[key])
    Reflect.deleteProperty(refs, key)
  }

  Object.assign(original.props[refs[BOARD_PROPERTY]], {
    x: 12,
    y: 23,
    width: 200,
    height: 180,
    rotation: 0.4
  })
  const before = JSON.stringify(original)
  const next = createSession({ document: original, validateDocument: true })

  try {
    await next.start(document.createElement('div'))
    expect(next.projection.get(id)).toMatchObject({
      x: 12,
      y: 23,
      text: 'Saved',
      rotation: 0.4,
      width: 200,
      height: 180
    })
    const saved = await next.core.save()
    const { board } = geometry(saved, id)

    expect(JSON.stringify(original)).toBe(before)
    const invalid = JSON.parse(JSON.stringify(saved))

    invalid.props[board.id].x = 0
    expect(() =>
      readPortableDocument(JSON.stringify({ version: 1, core: invalid }))
    ).toThrow()
  } finally {
    await next.dispose()
  }
})

it('replays original position and dimension journal edits after a checkpoint without changing the input', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const id = session.commands.create('rectangle', { x: 32, y: 34 })
  const original = JSON.parse(JSON.stringify(await session.core.save()))

  await session.dispose()
  const refs = original.sceneTree.elements[id].props
  const propertyId = refs[BOARD_PROPERTY]

  for (const key of ['position', 'dimension']) {
    Reflect.deleteProperty(original.props, refs[key])
    Reflect.deleteProperty(refs, key)
  }

  Object.assign(original.props[propertyId], {
    x: 32,
    y: 34,
    width: 180,
    height: 120,
    rotation: 0
  })
  const publication: SharedPublication = {
    publicationId: 'original-update',
    artifactId: 'a',
    transactionId: 2,
    origin: 'action',
    mode: 'atomic',
    slices: [
      {
        sliceId: 'first',
        orderedIds: [id],
        batches: [
          {
            batchId: 'edit',
            channel: SharedDataChannelNames.PROPS,
            deliveries: Object.entries({
              x: 50,
              width: 300,
              text: 'Restored'
            }).map(([key, after]) => ({
              deliveryId: key,
              eventName: EventTypes.UPDATE_PROPERTY,
              orderedIds: [propertyId],
              payload: { id: propertyId, key, after }
            }))
          }
        ]
      }
    ]
  }
  const records = [publication]
  const before = JSON.stringify(records)
  const loaded = createSession({
    document: original,
    records,
    validateDocument: true
  })

  try {
    await loaded.start(document.createElement('div'))
    expect(loaded.projection.get(id)).toMatchObject({
      x: 50,
      y: 34,
      width: 300,
      text: 'Restored'
    })
    expect(geometry(await loaded.core.save(), id)).toMatchObject({
      position: { x: 50 },
      dimension: { width: 300 }
    })
    expect(loaded.core.getUndoHistoryDepth()).toBe(0)
    expect(JSON.stringify(records)).toEqual(before)
  } finally {
    await loaded.dispose()
  }
})

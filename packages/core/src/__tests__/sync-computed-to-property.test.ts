// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import {
  Factory,
  LocalSharedDataChannel,
  type SharedPublication
} from '@asyra/factory'
import props, {
  propertyComponentRegistry,
  createPropertyComponentFromConfig,
  elementPropertyRegistry,
  registerPropertyComponent
} from '@asyra/props-manager'
import tree, {
  componentRegistry,
  createDynamicComponent
} from '@asyra/scene-tree'
import { runTransaction, runWithTransactionOwner } from '@asyra/reactive-events'
import {
  SharedDataChannelNames,
  type CreateElementData,
  type GroupInstanceTypes
} from '@asyra/utils'
import { Core } from '../core.js'

const type = 'sync-sample'
const metric = 'sync-metric'
const fields = [{ name: 'metric', type: metric, alias: ['score', 'caption'] }]
const ids = ['second', 'first']

beforeEach(() => {
  tree.reset()
  props.reset()
  propertyComponentRegistry.clear()
  componentRegistry.unregister(type)
  const config = {
    type: metric,
    defaults: { score: 0, caption: '' },
    persistKeys: ['score', 'caption'],
    valueKeys: ['score', 'caption']
  }

  registerPropertyComponent(
    metric,
    createPropertyComponentFromConfig(config),
    undefined,
    config
  )
  componentRegistry.register({
    type,
    idPrefix: type,
    namePrefix: 'Sample',
    constructor: createDynamicComponent(type, type, 'Sample', fields, {}),
    properties: fields,
    defaults: {}
  })
  elementPropertyRegistry.register(fields[0], type)
  tree.init()
  for (const id of ids) {
    tree.addNewElement(
      { id, type } as CreateElementData,
      tree.currentWorkspace as GroupInstanceTypes
    )
  }

  tree.cleanChanges()
  props.cleanChanges()
})

function fixture() {
  const factory = new Factory()

  factory.registerSharedDataChannel(
    SharedDataChannelNames.PROPS,
    new LocalSharedDataChannel()
  )
  const publications: SharedPublication[] = []

  factory.subscribeToSharedPublication((p) => publications.push(p))
  const core = new Core({
    inputSystem: {} as never,
    factory,
    props,
    render: {
      getViewportPosition: () => ({ x: 0, y: 0 }),

      getViewportScale: () => 1
    } as never,
    sceneTree: tree,
    selection: {} as never,
    systemContext: {} as never
  })

  const sync = (selection: readonly string[], keys: readonly string[]) =>
    runWithTransactionOwner(factory.getTransactionOwner(), () =>
      runTransaction(() => core.syncComputedToProperty(selection, keys))
    )

  const row = (id: string) => {
    const propertyId = tree.getElementById(id)?.props.getPropId('metric')

    if (!propertyId) {
      throw new Error('Missing metric binding')
    }

    return props.getPropertyById(propertyId)?.save()
  }

  return { core, factory, publications, sync, row }
}

it('syncs live string and number fields in order with one transaction and no retained readers', () => {
  const { core, factory, publications, sync, row } = fixture()

  core.updateLocalComputedData(
    ids.map((elementId, i) => ({
      elementId,
      values: { score: i + 1, caption: elementId }
    }))
  )
  const reader = vi.spyOn(tree, 'getElementComputedReader')

  try {
    expect(sync(ids, ['caption', 'score'])).toEqual({
      acceptedIds: ids,
      changed: true
    })
    expect(reader).not.toHaveBeenCalled()
    expect(row(ids[0])).toMatchObject({ score: 1, caption: 'second' })
    expect(row(ids[1])).toMatchObject({ score: 2, caption: 'first' })
    expect(sync(ids, ['caption'])).toMatchObject({ changed: false })
    expect(publications).toHaveLength(1)
    factory.undo()
    expect(row(ids[0])).toMatchObject({ score: 0, caption: '' })
    factory.redo()
    expect(row(ids[1])).toMatchObject({ score: 2, caption: 'first' })
    expect(publications).toHaveLength(3)
  } finally {
    reader.mockRestore()
    factory.transact.reset()
  }
})

it('rejects invalid suffixes before a write and skips empty work', () => {
  const { core, factory, publications, sync, row } = fixture()

  core.updateLocalComputedData(
    ids.map((elementId) => ({
      elementId,
      values: { score: 5, caption: 'live' }
    }))
  )
  expect(core.syncComputedToProperty(['absent'], [])).toEqual({
    acceptedIds: [],
    changed: false
  })
  expect(core.syncComputedToProperty([], ['score'])).toEqual({
    acceptedIds: [],
    changed: false
  })
  for (const keys of [
    ['score', 'score'],
    ['score', 'absent'],
    ['__proto__'],
    ['id']
  ]) {
    expect(() => sync(ids, keys)).toThrow()
  }

  expect(() => sync([ids[0], 'deleted'], ['score'])).toThrow()
  expect(() => sync([ids[0], ids[0]], ['score'])).toThrow()
  expect(row(ids[0])).toMatchObject({ score: 0, caption: '' })
  expect(publications).toHaveLength(0)
  expect(factory.getUndoHistoryDepth()).toBe(0)
  expect(sync(ids, ['score'])).toMatchObject({ changed: true })
  expect(row(ids[0])).toMatchObject({ score: 5, caption: '' })
  factory.transact.reset()
})

it('rolls a completed synchronization back with its outer transaction', () => {
  const { core, factory, publications, row } = fixture()
  const owner = factory.getTransactionOwner()

  core.updateLocalComputedData([{ elementId: ids[0], values: { score: 27 } }])
  expect(() =>
    runWithTransactionOwner(owner, () =>
      runTransaction(() => {
        const receipt = core.syncComputedToProperty([ids[0]], ['score'])

        expect(receipt.changed).toBe(true)
        expect(row(ids[0])).toMatchObject({ score: 27 })
        throw new Error('cancel edit')
      })
    )
  ).toThrow('cancel edit')
  expect(row(ids[0])).toMatchObject({ score: 0 })
  expect(factory.getUndoHistoryDepth()).toBe(0)
  expect(publications).toHaveLength(0)
  factory.transact.reset()
})

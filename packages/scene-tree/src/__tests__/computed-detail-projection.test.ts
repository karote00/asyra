import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import propsManager, {
  createPropertyComponentFromConfig,
  propertyComponentRegistry,
  registerPropertyComponent
} from '@asyra/props-manager'
import {
  EventTypes,
  runTransaction,
  subscribeToAppliedEventBatches
} from '@asyra/reactive-events'
import type {
  ComputedAttrs,
  ElementRawData,
  UpdateElementBatchChange
} from '@asyra/utils'
import sceneTree from '../sceneTree.js'
import componentRegistry from '../component-registry.js'
import { createDynamicComponent } from '../create-dynamic-component.js'
import { initSceneTreeSubscribes } from '../subscribes.js'

const propertyType = 'computed-detail-pose'
const elementType = 'computed-detail-element'
const definition = {
  type: propertyType,
  defaults: {
    position: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    privateValue: 0,
    positionUnit: 'm'
  },
  persistKeys: ['position', 'rotation', 'privateValue', 'positionUnit'],
  valueKeys: ['position', 'rotation'],
  unitKeys: ['positionUnit']
}
const releases: (() => void)[] = []

initSceneTreeSubscribes()

beforeEach(() => {
  sceneTree.reset()
  propsManager.reset()
  propertyComponentRegistry.clear()
  componentRegistry
    .getAll()
    .forEach((_, type) => componentRegistry.unregister(type))
  registerPropertyComponent(
    propertyType,
    createPropertyComponentFromConfig(definition),
    undefined,
    definition
  )
  const properties = [{ name: 'pose', type: propertyType }]

  componentRegistry.register({
    type: elementType,
    idPrefix: elementType,
    namePrefix: 'Detail Element',
    constructor: createDynamicComponent(
      elementType,
      elementType,
      'Detail Element',
      properties,
      {}
    ),
    properties,
    defaults: {}
  })
  sceneTree.init()
})
afterEach(() => {
  releases.splice(0).forEach((release) => release())
  vi.restoreAllMocks()
})

const create = (id: string, props?: ElementRawData['props']) => {
  const element = sceneTree.createElement(
    { id, type: elementType, ...(props ? { props } : {}) },
    false
  )

  if (!element) {
    throw new Error('Missing test element')
  }

  sceneTree.addToMap(element)
  const propertyId = element.props.getPropId('pose')

  if (!propertyId) {
    throw new Error('Missing test property binding')
  }

  const property = propsManager.getPropertyById(propertyId)

  if (!property) {
    throw new Error('Missing test property')
  }

  sceneTree.cleanChanges()
  propsManager.cleanChanges()

  return { element, propertyId, property }
}

const apply = (propertyId: string, values: Record<string, unknown>) => {
  const prepared = propsManager.preparePropertyMutationBatch({
    operations: [{ kind: 'values', propertyId, values }]
  })

  propsManager.applyPreparedPropertyMutationBatch(prepared)
}

const observe = () => {
  const batches: UpdateElementBatchChange[][] = []
  const subscription = subscribeToAppliedEventBatches((events) => {
    const changes = events.flatMap((event) =>
      event.type === EventTypes.UPDATE_COMPUTED_DATA && 'payload' in event
        ? [event.payload as UpdateElementBatchChange]
        : []
    )

    if (changes.length) {
      batches.push(changes)
    }
  })

  releases.push(() => subscription.unsubscribe())

  return batches
}

it('reuses resolved property definitions across target and root binding handoffs', () => {
  const { propertyId } = create('binding-owner')
  const registration = componentRegistry.get(elementType)

  if (!registration) {
    throw new Error('Missing test registration')
  }

  const definitions = registration.properties
  const definitionReads = vi.fn(() => definitions)
  const requests = [
    { kind: 'values' as const, elementId: 'binding-owner', values: { pose: 1 } }
  ]

  sceneTree.resolveElementPropertyTargets(requests)
  Object.defineProperty(registration, 'properties', {
    configurable: true,
    get: definitionReads
  })

  for (let index = 0; index < 128; index++) {
    const targets = sceneTree.resolveElementPropertyTargets(requests)
    const bindings = sceneTree.resolveElementPropertyBindings(
      targets.relations.map((relation) => ({
        elementId: relation.ownerElementId,
        propertyName: relation.ownerPropertyName,
        expectedRootId: relation.componentId
      }))
    )

    expect(bindings).toHaveLength(1)
    expect(bindings[0].relation.componentId).toBe(propertyId)
    expect(bindings[0].shared).toBe(false)
  }

  expect(definitionReads.mock.calls.length).toBe(0)
})

it('refreshes root definitions after redefinition and rejects stale bound roots', () => {
  const { element, propertyId } = create('binding-owner')
  const request = {
    elementId: 'binding-owner',
    propertyName: 'pose',
    expectedRootId: propertyId
  }

  expect(sceneTree.resolveElementPropertyBindings([request])[0].shared).toBe(
    false
  )
  create('shared-owner', {
    pose: propertyId
  } as unknown as ElementRawData['props'])
  expect(sceneTree.resolveElementPropertyBindings([request])[0].shared).toBe(
    true
  )
  expect(() =>
    sceneTree.resolveElementPropertyBindings([
      { ...request, expectedRootId: 'retired' }
    ])
  ).toThrow('stale')
  const registration = componentRegistry.get(elementType)

  if (!registration) {
    throw new Error('Missing test registration')
  }

  componentRegistry.unregister(elementType)
  componentRegistry.register({
    ...registration,
    properties: [{ name: 'pose', type: 'other-type' }]
  })
  expect(() => sceneTree.resolveElementPropertyBindings([request])).toThrow(
    'Invalid registered property binding'
  )
  componentRegistry.unregister(elementType)
  componentRegistry.register(registration)
  expect(
    sceneTree.resolveElementPropertyBindings([request])[0].relation.componentId
  ).toBe(propertyId)
  sceneTree.removeFromMap(element)
  expect(() => sceneTree.resolveElementPropertyBindings([request])).toThrow(
    'Missing registered element'
  )
})

it('preserves both accepted changes when a later value returns to the starting value', () => {
  const { element, propertyId } = create('ordered')
  const before = element.computed.get('position' as keyof ComputedAttrs)

  if (before === undefined) {
    throw new Error('Missing initial position')
  }

  const batches = observe()
  const middle = [4, 5, 6]

  sceneTree.projectLocalComputedDataFromChanges([
    { id: propertyId, key: 'position', before, after: middle },
    { id: propertyId, key: 'position', before: middle, after: before }
  ])
  expect(element.computed.get('position' as keyof ComputedAttrs)).toBe(before)
  expect(batches).toHaveLength(1)
  expect(batches[0][0].changes).toEqual([
    { owner: 'computed', key: 'position', before, after: middle },
    { owner: 'computed', key: 'position', before: middle, after: before }
  ])
})

it('forwards accepted fields without rereads and preserves unrelated computed presentation', () => {
  const { element, propertyId, property } = create('one')
  const animatedPosition = [9, 8, 7],
    animatedRotation = [0, 0, 1, 0]

  sceneTree.updateLocalComputedData([
    {
      elementId: 'one',
      values: { position: animatedPosition, rotation: animatedRotation }
    }
  ])
  const read = vi.spyOn(property, 'getValue')
  const batches = observe()
  const next = [1, 2, 3]

  apply(propertyId, { position: next })
  expect(read).not.toHaveBeenCalled()
  expect(element.computed.get('position' as keyof ComputedAttrs)).toBe(next)
  expect(element.computed.get('rotation' as keyof ComputedAttrs)).toBe(
    animatedRotation
  )
  expect(property.getValue().rotation).toEqual([0, 0, 0, 1])
  expect(batches).toHaveLength(1)
  expect(batches[0][0].changes).toHaveLength(1)
  expect(batches[0][0].changes[0].before).toBe(animatedPosition)
  expect(batches[0][0].changes[0].after).toBe(next)
})

it('preserves two real shared-source writes returning to the original value without commit reprojection', () => {
  const first = create('first')
  const second = create('second', {
    pose: first.propertyId
  } as unknown as ElementRawData['props'])
  const final = first.property.getValue().position
  const read = vi.spyOn(first.property, 'getValue')
  const batches = observe()
  const next = [3, 4, 5]

  runTransaction(() => {
    apply(first.propertyId, { position: next })
    expect(first.element.computed.get('position' as keyof ComputedAttrs)).toBe(
      next
    )
    expect(second.element.computed.get('position' as keyof ComputedAttrs)).toBe(
      next
    )
    apply(first.propertyId, { position: final })
  })
  expect(batches.map((batch) => batch.map((change) => change.id))).toEqual([
    ['first', 'second'],
    ['first', 'second']
  ])
  expect(
    batches.map((batch) => batch.map(({ changes }) => changes[0]))
  ).toEqual([
    ['first', 'second'].map(() => ({
      owner: 'computed',
      key: 'position',
      before: final,
      after: next
    })),
    ['first', 'second'].map(() => ({
      owner: 'computed',
      key: 'position',
      before: next,
      after: final
    }))
  ])
  expect(first.element.computed.get('position' as keyof ComputedAttrs)).toBe(
    final
  )
  expect(second.element.computed.get('position' as keyof ComputedAttrs)).toBe(
    final
  )
  expect(read).not.toHaveBeenCalled()
})

it('does not publish private or unit fields and retains explicit source restoration', () => {
  const { propertyId, property, element } = create('one')
  const animated = [8, 6, 4]
  const original = property.getValue().position

  sceneTree.updateLocalComputedData([
    { elementId: 'one', values: { position: animated } }
  ])
  const read = vi.spyOn(property, 'getValue')
  const batches = observe()

  apply(propertyId, { privateValue: 2, positionUnit: 'cm' })
  expect(read).not.toHaveBeenCalled()
  expect(batches).toHaveLength(0)
  expect(element.computed.get('position' as keyof ComputedAttrs)).toBe(animated)
  sceneTree.projectLocalComputedDataFromPropertyIds([propertyId])
  expect(element.computed.get('position' as keyof ComputedAttrs)).toBe(original)
  expect(read).toHaveBeenCalledTimes(1)
})

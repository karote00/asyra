import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PropsManager } from '@asyra/props-manager'
import {
  PropertyTypes,
  type ElementInstanceTypes,
  type PropertyComponentInstanceTypes
} from '@asyra/utils'
import { SceneTree } from '../sceneTree.js'
import Element from '../components/element.js'
import componentRegistry from '../component-registry.js'

const TARGET_ELEMENT_TYPE = 'scene-target-resolution-element'

class TargetResolutionElement extends Element {
  static readonly ordinaryPropertyDefinitions = Object.freeze([
    Object.freeze({
      name: PropertyTypes.POSITION,
      type: PropertyTypes.POSITION,
      alias: ['x', 'y']
    }),
    Object.freeze({
      name: PropertyTypes.DIMENSION,
      type: PropertyTypes.DIMENSION,
      alias: ['width', 'height']
    })
  ])

  _init(): void {
    super._init()
    this.data.type = TARGET_ELEMENT_TYPE
  }
}

const createProperty = (
  id: string,
  type: string
): PropertyComponentInstanceTypes =>
  ({
    get: vi.fn((key: string) => {
      if (key === 'id') {
        return id
      }

      if (key === 'type') {
        return type
      }

      return undefined
    })
  }) as unknown as PropertyComponentInstanceTypes

const createElement = (
  id: string,
  propertyIds: Readonly<Record<string, string>>
): ElementInstanceTypes =>
  ({
    props: {
      getPropId: vi.fn((name: string) => propertyIds[name])
    },
    get: vi.fn((key: string) => {
      if (key === 'id') {
        return id
      }

      if (key === 'type') {
        return TARGET_ELEMENT_TYPE
      }

      return undefined
    })
  }) as unknown as ElementInstanceTypes

describe('SceneTree element-property target resolution', () => {
  let sceneTree: SceneTree
  let propsManagerOwner: PropsManager
  let properties: Map<string, PropertyComponentInstanceTypes>

  beforeEach(() => {
    componentRegistry.unregister(TARGET_ELEMENT_TYPE)
    componentRegistry.register({
      type: TARGET_ELEMENT_TYPE,
      idPrefix: TARGET_ELEMENT_TYPE,
      namePrefix: 'Target Resolution Element',
      constructor: TargetResolutionElement,
      properties: [...TargetResolutionElement.ordinaryPropertyDefinitions],
      defaults: {}
    })

    properties = new Map([
      ['position-1', createProperty('position-1', PropertyTypes.POSITION)],
      ['dimension-1', createProperty('dimension-1', PropertyTypes.DIMENSION)]
    ])
    propsManagerOwner = {
      changes: [],
      getPropertyById: vi.fn((id: string) => properties.get(id))
    } as unknown as PropsManager
    sceneTree = new SceneTree(propsManagerOwner)
    sceneTree._elements.set(
      'element-1',
      createElement('element-1', {
        [PropertyTypes.POSITION]: 'position-1',
        [PropertyTypes.DIMENSION]: 'dimension-1'
      })
    )
    sceneTree._elements.set(
      'element-2',
      createElement('element-2', {
        [PropertyTypes.POSITION]: 'position-1',
        [PropertyTypes.DIMENSION]: 'dimension-1'
      })
    )
  })

  it('reads requested live keys once in order during multi-owner admission', () => {
    const get = vi.fn((key: string) => ({ x: 4, width: 12, height: 8 })[key])
    const ids = ['element-2', 'element-1']

    for (const id of ids) {
      const element = sceneTree.getElementById(id)

      if (!element) {
        throw new Error('Missing test element')
      }

      Object.assign(element, { computed: { get } })
    }

    const lookup = vi.spyOn(sceneTree, 'getElementById')
    const resolved = sceneTree.resolveElementPropertyTargets({
      elementIds: ids,
      keys: ['width', 'x']
    })

    expect(lookup.mock.calls).toEqual(ids.map((id) => [id]))
    expect(get.mock.calls).toEqual([['width'], ['x'], ['width'], ['x']])
    expect(resolved.orderedElementIds).toEqual(ids)
    expect(resolved.mutations.map((m) => m.values)).toEqual([
      { width: 12 },
      { x: 4 },
      { width: 12 },
      { x: 4 }
    ])
  })

  it('refuses a computed input batch if a getter changes membership during admission', () => {
    const element = sceneTree.getElementById('element-1')

    if (!element) {
      throw new Error('Missing test element')
    }

    Object.assign(element, {
      computed: {
        get: () => {
          sceneTree._elements.delete('element-1')

          return 12
        }
      }
    })
    expect(() =>
      sceneTree.resolveElementPropertyTargets({
        elementIds: ['element-1'],
        keys: ['width']
      })
    ).toThrow(/Membership changed/)
  })

  it('rejects invalid live values from a registered input before mutation', () => {
    const element = sceneTree.getElementById('element-1')

    if (!element) {
      throw new Error('Missing test element')
    }

    for (const value of [undefined, Infinity, NaN]) {
      Object.assign(element, { computed: { get: () => value } })
      expect(() =>
        sceneTree.resolveElementPropertyTargets({
          elementIds: ['element-1'],
          keys: ['width']
        })
      ).toThrow(/computed field/i)
    }
  })

  it('resolves an owner once for all requested aliases without serializing identities', () => {
    const stringify = vi.spyOn(JSON, 'stringify')
    let resolved: ReturnType<SceneTree['resolveElementPropertyTargets']>

    try {
      resolved = sceneTree.resolveElementPropertyTargets([
        { kind: 'values', elementId: 'element-1', values: { x: 12, y: 24 } }
      ])
      expect(stringify).not.toHaveBeenCalled()
      expect(propsManagerOwner.getPropertyById).toHaveBeenCalledTimes(1)
    } finally {
      stringify.mockRestore()
    }

    expect(resolved.relations).toHaveLength(1)
    expect(resolved.mutations).toEqual([
      { kind: 'values', propertyId: 'position-1', values: { x: 12, y: 24 } }
    ])
  })

  it('hands one owner its original values record without reading or materializing its fields', () => {
    const read = vi.fn(() => 12)
    const values = {
      get x() {
        return read()
      },

      y: 24
    }
    const resolved = sceneTree.resolveElementPropertyTargets([
      { kind: 'values', elementId: 'element-1', values }
    ])

    expect(read).not.toHaveBeenCalled()
    expect(resolved.mutations).toHaveLength(1)
    expect(resolved.mutations[0]).toMatchObject({
      kind: 'values',
      propertyId: 'position-1'
    })
    expect(resolved.mutations[0]).toHaveProperty('values', values)
    expect((resolved.mutations[0] as { values: unknown }).values).toBe(values)
    expect(propsManagerOwner.changes).toEqual([])
  })

  it('resolves one input signature per batch while validating each live binding and changed keys', () => {
    const registration = componentRegistry.get(TARGET_ELEMENT_TYPE)

    if (!registration) {
      throw new Error('Missing registration')
    }

    const input = componentRegistry.getPropertyInputs(registration)
    const lookup = vi.spyOn(input, 'get')

    try {
      const requests = Array.from({ length: 128 }, (_, index) => {
        const elementId = 'source-' + index

        sceneTree._elements.set(
          elementId,
          createElement(elementId, {
            [PropertyTypes.POSITION]: 'position-1',
            [PropertyTypes.DIMENSION]: 'dimension-1'
          })
        )

        return {
          kind: 'values' as const,
          elementId,
          values: { x: index, y: 1 }
        }
      })
      const resolved = sceneTree.resolveElementPropertyTargets(requests)

      expect(resolved.mutations).toHaveLength(128)
      expect(lookup).toHaveBeenCalledTimes(2)
      expect(propsManagerOwner.getPropertyById).toHaveBeenCalledTimes(128)
      const changed = sceneTree.resolveElementPropertyTargets([
        requests[0],
        { ...requests[1], values: { x: 3, width: 5 } }
      ])

      expect(changed.mutations.map((m) => m.propertyId)).toEqual([
        'position-1',
        'position-1',
        'dimension-1'
      ])
      sceneTree._elements.set(
        requests[1].elementId,
        createElement(requests[1].elementId, {
          [PropertyTypes.POSITION]: 'missing'
        })
      )
      expect(() => sceneTree.resolveElementPropertyTargets(requests)).toThrow(
        'invalid property owner relation'
      )
    } finally {
      lookup.mockRestore()
    }
  })

  it('resolves repeated single-owner batches without allocating a lookup Map per element', () => {
    const requests = Array.from({ length: 128 }, (_, index) => {
      const elementId = `target-${index}`

      sceneTree._elements.set(
        elementId,
        createElement(elementId, { [PropertyTypes.POSITION]: 'position-1' })
      )

      return { kind: 'values' as const, elementId, values: { x: index, y: 3 } }
    })

    sceneTree.resolveElementPropertyTargets(requests)
    const NativeMap = globalThis.Map
    const createMap = vi.spyOn(globalThis, 'Map')

    createMap.mockImplementation(function (entries) {
      return new NativeMap(entries)
    })

    let result: ReturnType<SceneTree['resolveElementPropertyTargets']>

    try {
      result = sceneTree.resolveElementPropertyTargets(requests)
      expect(createMap).not.toHaveBeenCalled()
    } finally {
      createMap.mockRestore()
    }

    expect(result.relations).toHaveLength(128)
    expect(result.mutations).toHaveLength(128)
    expect(result.orderedElementIds).toEqual(
      requests.map(({ elementId }) => elementId)
    )
    result.mutations.forEach((mutation, index) => {
      expect(mutation.values).toBe(requests[index].values)
      expect(mutation.propertyId).toBe('position-1')
    })
  })

  it('identifies unsupported authored property keys without applying a valid prefix', () => {
    let failure: unknown

    try {
      sceneTree.resolveElementPropertyTargets([
        { kind: 'values', elementId: 'element-1', values: { x: 12 } },
        { kind: 'values', elementId: 'element-2', values: { name: 'Tower' } }
      ])
    } catch (error) {
      failure = error
    }

    expect(failure).toMatchObject({
      name: 'ElementPropertyInputError',
      elementId: 'element-2',
      propertyKey: 'name'
    })
    expect(propsManagerOwner.changes).toEqual([])
    expect(sceneTree.changes).toEqual([])
  })

  it('resolves registration aliases once across batches and invalidates on redefinition', () => {
    const registration = componentRegistry.get(TARGET_ELEMENT_TYPE)

    if (!registration) {
      throw new Error('Missing target registration')
    }

    const aliases = vi.fn(() => ['x', 'y'])

    registration.properties = [
      {
        name: PropertyTypes.POSITION,
        type: PropertyTypes.POSITION,

        get alias() {
          return aliases()
        }
      }
    ]
    const requests = ['element-1', 'element-2'].map((elementId) => ({
      kind: 'values' as const,
      elementId,
      values: { x: 12 }
    }))

    sceneTree.resolveElementPropertyTargets(requests)
    sceneTree.resolveElementPropertyTargets(requests)
    expect(aliases).toHaveBeenCalledTimes(1)
    componentRegistry.unregister(TARGET_ELEMENT_TYPE)
    componentRegistry.register({
      ...registration,
      properties: [
        {
          name: PropertyTypes.POSITION,
          type: PropertyTypes.POSITION,
          alias: ['east']
        }
      ]
    })
    expect(() => sceneTree.resolveElementPropertyTargets(requests)).toThrow()
    expect(
      sceneTree.resolveElementPropertyTargets([
        { kind: 'values', elementId: 'element-1', values: { east: 2 } }
      ]).mutations
    ).toHaveLength(1)
  })

  it('does not classify broken property ownership as authored input', () => {
    properties.delete('position-1')
    let failure: unknown

    try {
      sceneTree.resolveElementPropertyTargets([
        { kind: 'values', elementId: 'element-1', values: { x: 12 } }
      ])
    } catch (error) {
      failure = error
    }

    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toHaveProperty('name', 'ElementPropertyInputError')
    expect(propsManagerOwner.changes).toEqual([])
  })

  it('resolves aliases to exact property ids and owner relations without mutation', () => {
    const values = { x: 12, y: 24, width: 160, height: 90 }
    const elementBefore = sceneTree.getElementById('element-1')
    const changesBefore = [...propsManagerOwner.changes]

    const resolvedTargets = sceneTree.resolveElementPropertyTargets([
      {
        kind: 'values',
        elementId: 'element-1',
        values
      }
    ])

    values.x = 999

    expect(resolvedTargets).toEqual({
      kind: 'resolved-element-property-targets',
      orderedElementIds: ['element-1'],
      relations: [
        {
          ownerElementId: 'element-1',
          ownerElementType: TARGET_ELEMENT_TYPE,
          ownerPropertyName: PropertyTypes.POSITION,
          componentId: 'position-1'
        },
        {
          ownerElementId: 'element-1',
          ownerElementType: TARGET_ELEMENT_TYPE,
          ownerPropertyName: PropertyTypes.DIMENSION,
          componentId: 'dimension-1'
        }
      ],
      mutations: [
        {
          kind: 'values',
          propertyId: 'position-1',
          values: { x: 12, y: 24 }
        },
        {
          kind: 'values',
          propertyId: 'dimension-1',
          values: { width: 160, height: 90 }
        }
      ]
    })
    expect(Object.isFrozen(resolvedTargets)).toBe(false)
    expect(Object.isFrozen(resolvedTargets.mutations)).toBe(false)
    expect(sceneTree.getElementById('element-1')).toBe(elementBefore)
    expect(propsManagerOwner.changes).toEqual(changesBefore)
    expect(sceneTree.changes).toEqual([])
  })

  it('resolves record patches without asking Scene to validate property values', () => {
    const resolvedTargets = sceneTree.resolveElementPropertyTargets([
      {
        kind: 'records',
        elementId: 'element-1',
        values: { width: 160 },
        records: [
          {
            key: PropertyTypes.DIMENSION,
            set: {
              variant: {
                arbitraryPayload: true
              }
            },
            remove: ['obsolete']
          }
        ]
      }
    ])

    expect(resolvedTargets.mutations).toEqual([
      {
        kind: 'records',
        propertyId: 'dimension-1',
        key: PropertyTypes.DIMENSION,
        values: { width: 160 },
        set: {
          variant: {
            arbitraryPayload: true
          }
        },
        remove: ['obsolete']
      }
    ])
    expect(resolvedTargets.relations).toEqual([
      {
        ownerElementId: 'element-1',
        ownerElementType: TARGET_ELEMENT_TYPE,
        ownerPropertyName: PropertyTypes.DIMENSION,
        componentId: 'dimension-1'
      }
    ])
  })

  it('preserves separate local field intentions for each shared owner', () => {
    const resolvedTargets = sceneTree.resolveElementPropertyTargets([
      {
        kind: 'values',
        elementId: 'element-1',
        values: { x: 12, y: 24 }
      },
      {
        kind: 'values',
        elementId: 'element-2',
        values: { x: 12, width: 160 }
      }
    ])

    expect(resolvedTargets.orderedElementIds).toEqual([
      'element-1',
      'element-2'
    ])
    expect(resolvedTargets.relations).toEqual([
      {
        ownerElementId: 'element-1',
        ownerElementType: TARGET_ELEMENT_TYPE,
        ownerPropertyName: PropertyTypes.POSITION,
        componentId: 'position-1'
      },
      {
        ownerElementId: 'element-2',
        ownerElementType: TARGET_ELEMENT_TYPE,
        ownerPropertyName: PropertyTypes.POSITION,
        componentId: 'position-1'
      },
      {
        ownerElementId: 'element-2',
        ownerElementType: TARGET_ELEMENT_TYPE,
        ownerPropertyName: PropertyTypes.DIMENSION,
        componentId: 'dimension-1'
      }
    ])
    expect(resolvedTargets.mutations).toEqual([
      {
        kind: 'values',
        propertyId: 'position-1',
        values: { x: 12, y: 24 }
      },
      { kind: 'values', propertyId: 'position-1', values: { x: 12 } },
      {
        kind: 'values',
        propertyId: 'dimension-1',
        values: { width: 160 }
      }
    ])
  })

  it('accepts distinct local values for two owners sharing the same source', () => {
    const result = sceneTree.resolveElementPropertyTargets([
      { kind: 'values', elementId: 'element-1', values: { x: 12 } },
      { kind: 'values', elementId: 'element-2', values: { x: 24 } }
    ])

    expect(result.mutations).toEqual([
      { kind: 'values', propertyId: 'position-1', values: { x: 12 } },
      { kind: 'values', propertyId: 'position-1', values: { x: 24 } }
    ])
    expect(propsManagerOwner.changes).toEqual([])
    expect(sceneTree.changes).toEqual([])
  })

  it('preserves independent local record operations for shared owners', () => {
    const resolvedTargets = sceneTree.resolveElementPropertyTargets([
      {
        kind: 'records',
        elementId: 'element-1',
        values: { width: 160 },
        records: [
          {
            key: PropertyTypes.DIMENSION,
            set: {
              shared: { value: 1 },
              first: { value: 2 }
            },
            remove: ['obsolete']
          }
        ]
      },
      {
        kind: 'records',
        elementId: 'element-2',
        values: { width: 160, height: 90 },
        records: [
          {
            key: PropertyTypes.DIMENSION,
            set: {
              shared: { value: 1 },
              second: { value: 3 }
            },
            remove: ['obsolete', 'later-obsolete']
          }
        ]
      }
    ])

    expect(resolvedTargets.mutations).toEqual([
      {
        kind: 'records',
        propertyId: 'dimension-1',
        key: PropertyTypes.DIMENSION,
        values: { width: 160 },
        set: { shared: { value: 1 }, first: { value: 2 } },
        remove: ['obsolete']
      },
      {
        kind: 'records',
        propertyId: 'dimension-1',
        key: PropertyTypes.DIMENSION,
        values: { width: 160, height: 90 },
        set: { shared: { value: 1 }, second: { value: 3 } },
        remove: ['obsolete', 'later-obsolete']
      }
    ])
  })

  it.each([
    {
      label: 'different payloads for one record',
      second: {
        set: { shared: { value: 2 } }
      }
    },
    {
      label: 'setting and removing one record',
      second: {
        remove: ['shared']
      }
    }
  ])(
    'rejects duplicate record patches inside one local owner: $label',
    ({ second }) => {
      expect(() =>
        sceneTree.resolveElementPropertyTargets([
          {
            kind: 'records',
            elementId: 'element-1',
            records: [
              {
                key: PropertyTypes.DIMENSION,
                set: { shared: { value: 1 } }
              }
            ]
          },
          {
            kind: 'records',
            elementId: 'element-1',
            records: [
              {
                key: PropertyTypes.DIMENSION,
                ...second
              }
            ]
          }
        ])
      ).toThrow(/unique active element ids/i)
    }
  )

  it('rejects a direct value replacement that conflicts with a record patch', () => {
    expect(() =>
      sceneTree.resolveElementPropertyTargets([
        {
          kind: 'records',
          elementId: 'element-1',
          values: {
            [PropertyTypes.DIMENSION]: ['replacement-child']
          },
          records: [
            {
              key: PropertyTypes.DIMENSION,
              set: {
                patched: { value: 1 }
              }
            }
          ]
        }
      ])
    ).toThrow(/conflicting.*dimension-1.*dimension/i)
  })

  it('rejects a later invalid target without returning a partial resolution or mutation prefix', () => {
    const propsChangesBefore = [...propsManagerOwner.changes]

    expect(() =>
      sceneTree.resolveElementPropertyTargets([
        {
          kind: 'values',
          elementId: 'element-1',
          values: { x: 12 }
        },
        {
          kind: 'values',
          elementId: 'missing-element',
          values: { width: 160 }
        }
      ])
    ).toThrow(/missing-element/i)

    expect(propsManagerOwner.changes).toEqual(propsChangesBefore)
    expect(sceneTree.changes).toEqual([])
    expect(sceneTree.getElementById('element-1')).toBeDefined()
  })

  it('returns an empty resolved target batch without freezing for an empty request', () => {
    const resolvedTargets = sceneTree.resolveElementPropertyTargets([])

    expect(resolvedTargets).toEqual({
      kind: 'resolved-element-property-targets',
      orderedElementIds: [],
      relations: [],
      mutations: []
    })
    expect(Object.isFrozen(resolvedTargets)).toBe(false)
    expect(Object.isFrozen(resolvedTargets.orderedElementIds)).toBe(false)
    expect(Object.isFrozen(resolvedTargets.relations)).toBe(false)
    expect(Object.isFrozen(resolvedTargets.mutations)).toBe(false)
  })
})

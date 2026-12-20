// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import core from '@asyra/core'
import {
  createDefaultFill,
  PropertyTypes,
  type SetterChangeRecord
} from '@asyra/utils'
import { fillsPropertyComponentDefinition } from '../props/components/fills-component.js'
import { strokesPropertyComponentDefinition } from '../props/components/strokes-component.js'
import { vectorPointsPropertyComponentDefinition } from '../props/components/vector-points-component.js'

const createVectorPointsComponent = () => {
  if (!('constructor' in vectorPointsPropertyComponentDefinition)) {
    throw new Error('Vector points property requires a constructor definition')
  }

  return new vectorPointsPropertyComponentDefinition.constructor({
    id: 'vector-points-parent',
    type: PropertyTypes.VECTOR_POINTS
  })
}

describe('children-map property component', () => {
  it('exposes record-map normalization through canonical child metadata', () => {
    if (
      !('constructor' in vectorPointsPropertyComponentDefinition) ||
      !(
        'canonicalChildren' in vectorPointsPropertyComponentDefinition &&
        vectorPointsPropertyComponentDefinition.canonicalChildren
      )
    ) {
      throw new Error(
        'Vector points property requires canonical child metadata'
      )
    }

    const relation =
      vectorPointsPropertyComponentDefinition.canonicalChildren as {
        key: string
        childType: string
        mode: string
        collection: string
        toChildData?: (
          item: Record<string, unknown>,
          childId?: string
        ) => Record<string, unknown> | null
      }

    expect(relation).toMatchObject({
      key: 'points',
      childType: PropertyTypes.VECTOR_POINT,
      mode: 'ids-or-objects',
      collection: 'array-or-record'
    })
    expect(
      relation.toChildData?.(
        {
          kind: 'anchor',
          x: 10,
          y: 20,
          anchorType: 'sharp',
          handleMode: 'none'
        },
        'canonical-point-id'
      )
    ).toMatchObject({
      id: 'canonical-point-id',
      kind: 'anchor',
      x: 10,
      y: 20
    })
  })

  it('records the parent child-id reference update after resolving children', () => {
    const component = createVectorPointsComponent()
    const changes: SetterChangeRecord[] = []

    component.on((change) => changes.push(change))

    component.set('points', ['vector-point-a'])

    expect(changes).toEqual([
      expect.objectContaining({
        id: 'vector-points-parent',
        key: 'points',
        before: [],
        after: ['vector-point-a']
      })
    ])
  })

  it('projects child values from the issuing Props Manager', () => {
    const PropsManager = core.deps.props
      .constructor as new () => typeof core.deps.props

    const createChild = (value: number) =>
      ({
        data: {
          id: 'shared-point',
          type: PropertyTypes.VECTOR_POINT,
          kind: 'anchor',
          x: value,
          y: 0,
          anchorType: 'sharp',
          handleMode: 'none'
        },

        get: (key: string) => {
          if (key === 'id') {
            return 'shared-point'
          }

          if (key === 'type') {
            return PropertyTypes.VECTOR_POINT
          }

          if (key === 'kind') {
            return 'anchor'
          }

          if (key === 'x') {
            return value
          }

          if (key === 'y') {
            return 0
          }

          if (key === 'anchorType') {
            return 'sharp'
          }

          if (key === 'handleMode') {
            return 'none'
          }
        },

        on: () => () => undefined
      }) as never

    const createComposition = (value: number) => {
      const manager = new PropsManager()

      manager.addToMap(createChild(value))
      const parent = createVectorPointsComponent()

      parent.load({
        id: 'vector-points-parent',
        type: PropertyTypes.VECTOR_POINTS,
        points: ['shared-point']
      })
      manager.addToMap(parent)
      manager.cleanChanges()

      return { manager, parent }
    }

    const first = createComposition(1)
    const second = createComposition(2)

    expect(first.parent.getValue().points).toEqual({
      'shared-point': expect.objectContaining({ id: 'shared-point', x: 1 })
    })
    expect(second.parent.getValue().points).toEqual({
      'shared-point': expect.objectContaining({ id: 'shared-point', x: 2 })
    })
  })

  it('does not allocate per-child subscriptions for indexed relationships', () => {
    const PropsManager = core.deps.props
      .constructor as new () => typeof core.deps.props
    const manager = new PropsManager()
    const child = {
      data: {
        id: 'active-child',
        type: PropertyTypes.VECTOR_POINT,
        kind: 'anchor',
        x: 0,
        y: 0,
        anchorType: 'sharp',
        handleMode: 'none'
      },

      get: (key: string) => {
        if (key === 'id') {
          return 'active-child'
        }

        if (key === 'type') {
          return PropertyTypes.VECTOR_POINT
        }

        return undefined
      },

      on: vi.fn(() => () => undefined)
    }

    manager.addToMap(child as never)
    const parent = createVectorPointsComponent()

    parent.load({
      id: 'vector-points-parent',
      type: PropertyTypes.VECTOR_POINTS,
      points: ['active-child']
    })

    expect(child.on).not.toHaveBeenCalled()
  })
})

describe('stroke child relationship projection', () => {
  it('declares fill and stroke roots as record-capable relations', () => {
    expect(fillsPropertyComponentDefinition.children).toMatchObject({
      key: 'fills',
      mode: 'ids-or-objects',
      collection: 'array-or-record'
    })
    expect(strokesPropertyComponentDefinition.children).toMatchObject({
      key: 'strokes',
      mode: 'ids-or-objects',
      collection: 'array-or-record'
    })
  })

  it('binds keyed record creation to the canonical child id', () => {
    const fillAdapter = fillsPropertyComponentDefinition.children?.toChildData
    const strokeAdapter =
      strokesPropertyComponentDefinition.children?.toChildData

    if (!fillAdapter || !strokeAdapter) {
      throw new Error('Fill and stroke relationships require child adapters')
    }

    expect(fillAdapter({ color: '#123456' }, 'fill-canonical')).toMatchObject({
      id: 'fill-canonical',
      type: PropertyTypes.FILL,
      color: '#123456'
    })
    expect(strokeAdapter({ width: 4 }, 'stroke-canonical')).toMatchObject({
      id: 'stroke-canonical',
      type: PropertyTypes.STROKE,
      width: 4
    })
  })

  it('keeps Stroke updates sparse so width edits cannot reset color or style', () => {
    const adapter = strokesPropertyComponentDefinition.children?.toChildData

    expect(adapter?.({ width: 8 }, 'stroke-canonical')).toEqual({
      id: 'stroke-canonical',
      type: PropertyTypes.STROKE,
      width: 8
    })
  })

  it('keeps fill record patches sparse so omitted fields retain canonical values', () => {
    const adapter = fillsPropertyComponentDefinition.children?.toChildData

    expect(adapter?.({ opacity: 0.35 }, 'fill-canonical')).toEqual({
      id: 'fill-canonical',
      type: PropertyTypes.FILL,
      opacity: 0.35
    })
    expect(adapter?.({ gradient: null }, 'fill-canonical')).toEqual({
      id: 'fill-canonical',
      type: PropertyTypes.FILL,
      gradient: null
    })
  })

  it('rebinds the nested fill identity to the canonical stroke child id', () => {
    if (
      !('children' in strokesPropertyComponentDefinition) ||
      !strokesPropertyComponentDefinition.children?.toValue
    ) {
      throw new Error('Strokes property requires child value projection')
    }

    const fill = createDefaultFill({ id: '' })
    const projected = strokesPropertyComponentDefinition.children.toValue(
      {
        get: (key: string) => {
          if (key === 'fill') {
            return fill
          }

          return key
        }
      },
      'stroke-canonical'
    ) as { fill?: { id?: unknown }; id?: unknown }

    expect(projected.id).toBe('stroke-canonical')
    expect(projected.fill).toEqual({
      ...fill,
      id: 'stroke-canonical'
    })
    expect(fill.id).toBe('')
  })
})

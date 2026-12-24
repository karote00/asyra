// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  changeComputedData: vi.fn(),
  preview: vi.fn(),
  commitPropertyChanges: vi.fn(),
  getElementById: vi.fn(),
  patchElementProperties: vi.fn(),
  runTransaction: vi.fn((operation: () => unknown) => operation()),
  updatePropertyById: vi.fn()
}))

vi.mock('../../contexts', () => ({
  default: {
    updateLocalComputedData: mocks.preview,
    changeComputedData: mocks.changeComputedData,
    commitPropertyChanges: mocks.commitPropertyChanges,

    getElementComputedData: (elementId: string) =>
      mocks.getElementById(elementId)?.getAllComputedData(),

    getElementMetadata: (elementId: string) => {
      const element = mocks.getElementById(elementId)

      return element
        ? {
            id: elementId,
            type: element.get('type')
          }
        : undefined
    },

    patchElementProperties: mocks.patchElementProperties,
    updatePropertyById: mocks.updatePropertyById
  }
}))

vi.mock('../transaction', () => ({
  transactionApis: {
    runTransaction: mocks.runTransaction
  }
}))

import { strokeApis } from '../strokes'

describe('stroke common API primary-color boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.patchElementProperties.mockImplementation((updates) => ({
      acceptedIds: [
        ...new Set(
          updates.map((update: { elementId: string }) => update.elementId)
        )
      ],
      changed: updates.length > 0
    }))
    mocks.getElementById.mockReturnValue({
      get: (key: string) => (key === 'type' ? 'vector' : undefined),

      getAllComputedData: () => ({
        strokes: [
          {
            id: 'stroke-1',
            type: 'stroke',
            style: 'solid',
            position: 'center',
            width: 3,
            dash: 20,
            gap: 20,
            fill: {
              id: 'stroke-1',
              type: 'fill',
              color: '#5B3A29',
              colorFormat: 'hex',
              opacity: 1,
              visible: true
            },
            joinType: 'miter',
            capType: 'butt',
            miterAngle: 28.96
          }
        ]
      })
    })
  })

  it('adds and removes one repeatable stroke through canonical record patches', () => {
    const strokeId = strokeApis.addStroke('whisker-1', { undoable: true }).value

    expect(strokeId).toEqual(expect.any(String))
    expect(strokeId).not.toBe('')
    expect(mocks.patchElementProperties).toHaveBeenNthCalledWith(
      1,
      [
        {
          elementId: 'whisker-1',
          records: [
            {
              key: 'strokes',
              set: {
                [strokeId as string]: expect.objectContaining({
                  fill: expect.objectContaining({
                    id: strokeId,
                    type: 'fill'
                  }),
                  style: 'solid',
                  width: 1
                })
              }
            }
          ]
        }
      ],
      { undoable: true }
    )

    expect(
      strokeApis.removeStroke('whisker-1', 'stroke-1', { undoable: true }).value
    ).toBe(true)
    expect(mocks.patchElementProperties).toHaveBeenNthCalledWith(
      2,
      [
        {
          elementId: 'whisker-1',
          records: [
            {
              key: 'strokes',
              remove: ['stroke-1']
            }
          ]
        }
      ],
      { undoable: true }
    )
    expect(mocks.runTransaction).toHaveBeenCalledTimes(2)
  })

  it('reads and patches the first canonical stroke through one Core record batch', () => {
    expect(strokeApis.getPrimaryStrokeColor('whisker-1')).toBe('#5B3A29')

    expect(
      strokeApis.updatePrimaryStrokeColor('whisker-1', '#2563EB', {
        sharedDelivery: 'transaction-end',
        undoable: true
      })
    ).toBe(true)

    expect(mocks.patchElementProperties).toHaveBeenCalledWith(
      [
        {
          elementId: 'whisker-1',
          records: [
            {
              key: 'strokes',
              set: {
                'stroke-1': {
                  style: 'solid',
                  position: 'center',
                  width: 3,
                  dash: 20,
                  gap: 20,
                  fill: {
                    color: '#2563EB',
                    colorFormat: 'hex',
                    id: 'stroke-1',
                    opacity: 1,
                    type: 'fill',
                    visible: true
                  },
                  joinType: 'miter',
                  capType: 'butt',
                  miterAngle: 28.96
                }
              }
            }
          ]
        }
      ],
      {
        sharedDelivery: 'transaction-end',
        undoable: true
      }
    )
    expect(mocks.updatePropertyById).not.toHaveBeenCalled()
    expect(mocks.commitPropertyChanges).not.toHaveBeenCalled()
    expect(mocks.changeComputedData).not.toHaveBeenCalled()
  })

  it('returns false without a write for missing strokes or an unchanged color', () => {
    expect(strokeApis.updatePrimaryStrokeColor('whisker-1', '#5B3A29')).toBe(
      false
    )
    mocks.getElementById.mockReturnValue({
      get: () => 'vector',

      getAllComputedData: () => ({ strokes: [] })
    })

    expect(strokeApis.getPrimaryStrokeColor('missing-stroke')).toBeNull()
    expect(
      strokeApis.updatePrimaryStrokeColor('missing-stroke', '#2563EB')
    ).toBe(false)
    expect(mocks.patchElementProperties).not.toHaveBeenCalled()
  })

  it('applies ordered primary stroke colors with one Core patch batch', () => {
    mocks.getElementById.mockImplementation((elementId: string) => ({
      get: (key: string) => (key === 'type' ? 'vector' : undefined),

      getAllComputedData: () => ({
        strokes: [
          {
            id: `stroke-${elementId}`,
            type: 'stroke',
            fill: {
              color: '#5B3A29',
              id: `stroke-${elementId}`,
              type: 'fill'
            }
          }
        ]
      })
    }))
    const options = {
      sharedDelivery: 'immediate',
      undoable: true
    } as const

    expect(
      strokeApis.updatePrimaryStrokeColors(
        [
          { color: '#2563EB', elementId: 'whisker-left' },
          { color: '#2563EB', elementId: 'whisker-right' }
        ],
        options
      )
    ).toEqual(['changed', 'changed'])
    expect(mocks.patchElementProperties).toHaveBeenCalledOnce()
    expect(mocks.patchElementProperties).toHaveBeenCalledWith(
      [
        {
          elementId: 'whisker-left',
          records: [
            {
              key: 'strokes',
              set: {
                'stroke-whisker-left': {
                  fill: {
                    color: '#2563EB',
                    id: 'stroke-whisker-left',
                    type: 'fill'
                  }
                }
              }
            }
          ]
        },
        {
          elementId: 'whisker-right',
          records: [
            {
              key: 'strokes',
              set: {
                'stroke-whisker-right': {
                  fill: {
                    color: '#2563EB',
                    id: 'stroke-whisker-right',
                    type: 'fill'
                  }
                }
              }
            }
          ]
        }
      ],
      options
    )
    expect(mocks.runTransaction).toHaveBeenCalledOnce()
    expect(mocks.updatePropertyById).not.toHaveBeenCalled()
    expect(mocks.commitPropertyChanges).not.toHaveBeenCalled()
    expect(mocks.changeComputedData).not.toHaveBeenCalled()
  })

  it('aligns partial batch results and skips an empty transaction', () => {
    mocks.getElementById.mockImplementation((elementId: string) => {
      if (elementId === 'missing') {
        return undefined
      }

      return {
        get: (key: string) => (key === 'type' ? 'vector' : undefined),

        getAllComputedData: () => ({
          strokes: [
            {
              fill: {
                color: '#5B3A29',
                id: `stroke-${elementId}`,
                type: 'fill'
              },
              id: `stroke-${elementId}`,
              type: 'stroke'
            }
          ]
        })
      }
    })

    expect(
      strokeApis.updatePrimaryStrokeColors([
        { color: '#2563EB', elementId: 'changed' },
        { color: '#5B3A29', elementId: 'unchanged' },
        { color: '#2563EB', elementId: 'missing' }
      ])
    ).toEqual(['changed', 'unchanged', 'unavailable'])
    expect(mocks.patchElementProperties).toHaveBeenCalledOnce()
    expect(mocks.patchElementProperties).toHaveBeenCalledWith(
      [
        {
          elementId: 'changed',
          records: [
            {
              key: 'strokes',
              set: {
                'stroke-changed': {
                  fill: {
                    color: '#2563EB',
                    id: 'stroke-changed',
                    type: 'fill'
                  }
                }
              }
            }
          ]
        }
      ],
      undefined
    )
    expect(mocks.runTransaction).toHaveBeenCalledOnce()

    vi.clearAllMocks()
    mocks.getElementById.mockReturnValue({
      get: (key: string) => (key === 'type' ? 'vector' : undefined),

      getAllComputedData: () => ({
        strokes: [
          {
            fill: {
              color: '#5B3A29',
              id: 'stroke-unchanged',
              type: 'fill'
            },
            id: 'stroke-unchanged',
            type: 'stroke'
          }
        ]
      })
    })
    expect(
      strokeApis.updatePrimaryStrokeColors([
        { color: '#5B3A29', elementId: 'unchanged' }
      ])
    ).toEqual(['unchanged'])
    expect(mocks.patchElementProperties).not.toHaveBeenCalled()
    expect(mocks.runTransaction).not.toHaveBeenCalled()
  })

  it('does not publish old unrelated Stroke fields when changing width', () => {
    strokeApis.updateStrokeFields('whisker-1', 'stroke-1', { width: 8 })
    expect(
      mocks.patchElementProperties.mock.calls[0][0][0].records[0].set
    ).toEqual({
      'stroke-1': { width: 8 }
    })
  })

  it('admits all targets before applying a multi-owner Stroke patch', () => {
    mocks.getElementById.mockImplementation((id: string) =>
      id === 'missing'
        ? undefined
        : {
            get: () => 'rect',

            getAllComputedData: () => ({ strokes: [{ id: 'stroke-1' }] })
          }
    )
    expect(() =>
      strokeApis.updateStrokeFieldsBatch([
        { elementId: 'valid', strokeId: 'stroke-1', patch: { width: 8 } },
        { elementId: 'missing', strokeId: 'stroke-1', patch: { width: 8 } }
      ])
    ).toThrow('Missing Stroke')
    expect(mocks.patchElementProperties).not.toHaveBeenCalled()
  })

  it('prepares repeated targets once and emits all patches in one transaction', () => {
    strokeApis.updateStrokeFieldsBatch([
      { elementId: 'a', strokeId: 'stroke-1', patch: { width: 5 } },
      { elementId: 'a', strokeId: 'stroke-1', patch: { dash: 8 } },
      { elementId: 'b', strokeId: 'stroke-1', patch: { width: 9 } }
    ])
    expect(mocks.runTransaction).toHaveBeenCalledOnce()
    expect(mocks.patchElementProperties).toHaveBeenCalledOnce()
    expect(
      mocks.patchElementProperties.mock.calls[0][0].map(
        (p: { elementId: string }) => p.elementId
      )
    ).toEqual(['a', 'a', 'b'])
    // Read Stroke targets once per owner; do not read unrelated geometry.
    expect(mocks.getElementById.mock.calls).toEqual([['a'], ['b']])
    mocks.getElementById.mockClear()
    strokeApis.updateStrokeFieldsBatch([
      { elementId: 'a', strokeId: 'stroke-1', patch: { width: 10 } }
    ])
    expect(mocks.getElementById).toHaveBeenCalledExactlyOnceWith('a')
  })

  it('validates empty patch targets and rejects unknown fields before a write', () => {
    expect(() =>
      strokeApis.updateStrokeFieldsBatch([
        {
          elementId: 'missing',
          strokeId: 'absent',
          patch: { width: undefined }
        }
      ])
    ).toThrow('Missing Stroke')
    expect(mocks.getElementById).toHaveBeenCalledExactlyOnceWith('missing')
    expect(() =>
      strokeApis.updateStrokeFieldsBatch([
        { elementId: 'a', strokeId: 'stroke-1', patch: { width: 5 } },
        {
          elementId: 'b',
          strokeId: 'stroke-1',
          patch: { id: 'other' } as never
        }
      ])
    ).toThrow('Invalid Stroke patch field')
    expect(mocks.patchElementProperties).not.toHaveBeenCalled()
  })

  it('patches canonical stroke fields without forwarding UI aggregation metadata', () => {
    strokeApis.updateStrokeField('whisker-1', 'stroke-1', 'width', 5, {
      undoable: true
    })

    expect(mocks.patchElementProperties).toHaveBeenCalledOnce()
    expect(mocks.patchElementProperties).toHaveBeenCalledWith(
      [
        {
          elementId: 'whisker-1',
          records: [
            {
              key: 'strokes',
              set: {
                'stroke-1': {
                  width: 5
                }
              }
            }
          ]
        }
      ],
      { undoable: true }
    )
    expect(mocks.updatePropertyById).not.toHaveBeenCalled()
    expect(mocks.commitPropertyChanges).not.toHaveBeenCalled()
    expect(mocks.changeComputedData).not.toHaveBeenCalled()
  })

  it('changes stroke fields without rewriting independently transformed vector geometry', () => {
    const currentStroke = {
      id: 'stroke-1',
      type: 'stroke',
      width: 3
    }

    mocks.getElementById.mockReturnValue({
      get: (key: string) => (key === 'type' ? 'vector' : undefined),

      getAllComputedData: () => ({
        strokes: [currentStroke],
        height: 999,
        networks: {
          network: {
            id: 'network',
            segmentIds: [],
            pointIds: ['point-1'],
            closed: false
          }
        },
        pointCoordinateSpace: 'workspace',
        points: {
          'point-1': {
            id: 'point-1',
            kind: 'anchor',
            anchorType: 'sharp',
            handleMode: 'none',
            x: 30,
            y: 40
          }
        },
        segments: {},
        width: 999,
        x: 0,
        y: 0
      })
    })

    strokeApis.updateStrokeFields(
      'whisker-1',
      'stroke-1',
      {
        width: 5
      },
      { undoable: true }
    )

    expect(mocks.patchElementProperties).toHaveBeenCalledOnce()
    expect(mocks.patchElementProperties).toHaveBeenCalledWith(
      [
        {
          elementId: 'whisker-1',
          records: [
            {
              key: 'strokes',
              set: {
                'stroke-1': {
                  width: 5
                }
              }
            }
          ]
        }
      ],
      { undoable: true }
    )
    expect(mocks.changeComputedData).not.toHaveBeenCalled()
  })
})

it('retains Stroke creation, unavailable removal and unchanged batch evidence', () => {
  mocks.getElementById.mockReturnValue({
    get: () => 'rect',

    getAllComputedData: () => ({ strokes: [{ id: 'stroke-1' }] })
  })
  mocks.patchElementProperties.mockReturnValue({
    acceptedIds: ['a'],
    changed: true
  })
  expect(strokeApis.addStroke('a')).toMatchObject({
    acceptedIds: ['a'],
    unavailableIds: [],
    changed: true,
    value: expect.any(String)
  })
  expect(strokeApis.removeStroke('a', 'missing')).toMatchObject({
    acceptedIds: [],
    unavailableIds: ['a'],
    changed: false,
    value: false
  })
  mocks.patchElementProperties.mockReturnValue({
    acceptedIds: ['a'],
    changed: false
  })
  expect(
    strokeApis.updateStrokeFieldsBatch([
      { elementId: 'a', strokeId: 'stroke-1', patch: { width: 1 } }
    ])
  ).toMatchObject({ acceptedIds: ['a'], unavailableIds: [], changed: false })
  mocks.getElementById.mockReturnValue(undefined)
  expect(() =>
    strokeApis.updateStrokeFieldsBatch([
      { elementId: 'missing', strokeId: 'missing', patch: {} }
    ])
  ).toThrow()
})

it('previews a stroke without submitting its fields or replacing sibling strokes', () => {
  vi.clearAllMocks()
  const strokes = [
    { id: 'a', width: 1 },
    { id: 'b', width: 4 }
  ]

  mocks.getElementById.mockReturnValue({
    getAllComputedData: () => ({ strokes })
  })
  strokeApis.previewStroke('element', 'a', { width: 3 })
  expect(mocks.preview).toHaveBeenCalledExactlyOnceWith([
    {
      elementId: 'element',
      values: { strokes: [{ id: 'a', width: 3 }, strokes[1]] }
    }
  ])
  expect(mocks.patchElementProperties).not.toHaveBeenCalled()
  expect(strokes[0].width).toBe(1)
})

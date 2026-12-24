// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  updateElementProperties: vi.fn(),
  elementLocalToWorkspace: vi.fn(),
  workspaceToElementLocal: vi.fn(),
  getCanvasPositionFromWorkspace: vi.fn(
    (position: { x: number; y: number }) => position
  ),
  moveElementsWithGroupGeometry: vi.fn(),
  normalizeGroupsForElements: vi.fn(),
  projectGroupGeometryPropertyUpdates: vi.fn(
    (
      _core: unknown,
      updates: readonly {
        elementId: string
        values: Readonly<Record<string, unknown>>
      }[]
    ) => updates
  ),
  runTransaction: vi.fn((operation: () => unknown) => operation()),
  setVectorElementPosition: vi.fn()
}))

vi.mock('@asyra/core', async (original) => ({
  ...(await original<typeof import('@asyra/core')>()),
  runTransaction: mocks.runTransaction
}))

vi.mock('@asyra/preset', async (original) => ({
  ...(await original<typeof import('@asyra/preset')>()),
  InputSystemEvents: {},
  moveElementsWithGroupGeometry: mocks.moveElementsWithGroupGeometry,
  normalizeGroupsForElements: mocks.normalizeGroupsForElements,
  projectGroupGeometryPropertyUpdates: mocks.projectGroupGeometryPropertyUpdates
}))

vi.mock('../../../contexts', () => {
  const element = {
    get: (key: string) => {
      if (key === 'type') {
        return 'rect'
      }

      return undefined
    },

    getAllComputedData: () => ({
      x: 10,
      y: 20,
      width: 30,
      height: 40
    })
  }
  const group = {
    get: (key: string) => {
      if (key === 'type') {
        return 'group'
      }

      return undefined
    },

    getAllComputedData: () => ({
      x: 10,
      y: 20,
      width: 30,
      height: 40
    })
  }

  return {
    default: {
      elementLocalToWorkspace: mocks.elementLocalToWorkspace,
      workspaceToElementLocal: mocks.workspaceToElementLocal,
      getCanvasBounds: vi.fn(() => ({
        bottom: 0,
        height: 0,
        left: 8,
        right: 0,
        top: 12,
        width: 0
      })),
      getElementComputedData: vi.fn((elementId: string) => {
        if (elementId === 'rect-1' || elementId === 'group-1') {
          return {
            height: 40,
            width: 30,
            x: 10,
            y: 20
          }
        }

        return undefined
      }),

      getCurrentWorkspaceId: () => 'workspace',

      getElementChildren: vi.fn(() => ({ elementIds: ['rect-1', 'group-1'] })),
      getElementMetadata: vi.fn((id: string) => {
        if (id === 'missing') {
          return undefined
        }

        const types: Record<string, string> = {
          'group-1': 'group',
          'frame-1': 'frame',
          workspace: 'workspace'
        }

        return {
          childCount: id === 'workspace' ? 2 : 0,
          type: types[id] ?? 'rect'
        }
      }),
      getElementData: vi.fn((elementId: string) => {
        if (elementId === 'frame-1') {
          return { type: 'frame' }
        }

        if (elementId === 'rect-1') {
          return { type: 'rect' }
        }

        if (elementId === 'group-1') {
          return { type: 'group' }
        }

        return undefined
      }),
      hasProjectedElement: vi.fn(
        (elementId: string) => elementId === 'rect-1' || elementId === 'group-1'
      ),
      updateElementProperties: mocks.updateElementProperties,
      isContainerType: vi.fn(() => false)
    },
    sceneTree: {
      currentWorkspace: undefined,
      getElementById: vi.fn((elementId: string) => {
        if (elementId === 'rect-1') {
          return element
        }

        if (elementId === 'group-1') {
          return group
        }

        return undefined
      }),
      workspace: 'workspace'
    }
  }
})

vi.mock('../vector-apis', () => ({
  vectorApis: {
    setVectorElementPosition: mocks.setVectorElementPosition
  }
}))

vi.mock('../../viewport', () => ({
  viewportApis: {
    getCanvasPositionFromWorkspace: mocks.getCanvasPositionFromWorkspace
  }
}))

import core from '../../../contexts'
import { elementApis } from '../apis'
import { updateElementProperties } from '../update-element-properties'

describe('Group geometry mutation handoff', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.updateElementProperties.mockImplementation((updates) => ({
      acceptedIds: updates.map(
        (update: { elementId: string }) => update.elementId
      ),
      changed: true
    }))
    mocks.projectGroupGeometryPropertyUpdates.mockImplementation(
      (_core, updates) => updates
    )
    mocks.elementLocalToWorkspace.mockImplementation(
      (_elementId: string, { x, y }: { x: number; y: number }) => ({
        x: 100 + x * 2,
        y: 200 + y * 2
      })
    )
  })

  it('returns canonical mutation evidence using original caller identities', () => {
    mocks.projectGroupGeometryPropertyUpdates.mockReturnValueOnce([
      { elementId: 'child-1', values: { x: 2 } }
    ])
    mocks.updateElementProperties.mockReturnValueOnce({
      acceptedIds: ['child-1'],
      changed: true
    })
    expect(updateElementProperties(['group-1'], { x: 2 })).toEqual({
      acceptedIds: ['group-1'],
      changed: true
    })
  })

  it('preserves validated no-op receipts and validates empty values', () => {
    mocks.updateElementProperties.mockReturnValueOnce({
      acceptedIds: ['rect-1'],
      changed: false
    })
    expect(updateElementProperties(['rect-1'], {})).toEqual({
      acceptedIds: ['rect-1'],
      changed: false
    })
    mocks.updateElementProperties.mockImplementationOnce(() => {
      throw new Error('Missing target')
    })
    expect(() => updateElementProperties(['missing'], {})).toThrow(
      'Missing target'
    )
    expect(updateElementProperties([], {})).toEqual({
      acceptedIds: [],
      changed: false
    })
  })

  it('rejects a Frame dimension before submitting any mixed-target property writes', () => {
    expect(() =>
      updateElementProperties(['rect-1', 'frame-1'], { width: 30 })
    ).toThrow(/frame/i)
    expect(mocks.updateElementProperties).not.toHaveBeenCalled()
  })

  it('avoids geometry and layout queries for an unrelated property', () => {
    vi.mocked(core.getElementMetadata).mockClear()
    updateElementProperties(['rect-1'], { opacity: 0.5 })
    expect(core.getElementMetadata).not.toHaveBeenCalled()
    expect(core.getElementData).not.toHaveBeenCalled()
  })

  it('stops a workspace query at the frontmost hit without reading the rest of the hierarchy', () => {
    const hit = vi
      .spyOn(elementApis, 'isPointInsideElement')
      .mockReturnValue(true)

    try {
      expect(elementApis.getElementIdAtWorkspacePos({ x: 6, y: 7 })).toBe(
        'group-1'
      )
      expect(hit).toHaveBeenCalledOnce()
      expect(core.getElementMetadata).not.toHaveBeenCalledWith('rect-1')
      expect(core.getElementData).not.toHaveBeenCalled()
    } finally {
      hit.mockRestore()
    }
  })

  it('reads flags and drag bounds without requesting the document or complete vector data', () => {
    expect(elementApis.getElementType('rect-1')).toBe('rect')
    expect(elementApis.isElementLocked('rect-1')).toBe(false)
    expect(elementApis.isElementVisible('rect-1')).toBe(true)
    expect(core.getElementData).not.toHaveBeenCalled()
    expect(elementApis.getElementBounds('rect-1')).toMatchObject({
      x: 10,
      y: 20
    })
    expect(core.getElementComputedData).toHaveBeenCalledWith('rect-1', [
      'x',
      'y',
      'width',
      'height'
    ])
  })

  it('projects identity-safe element bounds into client coordinates', () => {
    expect(elementApis.getElementClientBounds('rect-1')).toEqual({
      x: 108,
      y: 212,
      width: 60,
      height: 80
    })
    expect(mocks.elementLocalToWorkspace).toHaveBeenCalledTimes(4)
    expect(mocks.getCanvasPositionFromWorkspace).toHaveBeenCalledTimes(4)
  })

  it('keeps explicit hierarchy-operation Group normalization available', () => {
    const options = { sharedDelivery: 'immediate' } as const

    elementApis.normalizeGroupGeometryForElements(['rect-1'], options)

    expect(mocks.normalizeGroupsForElements).toHaveBeenCalledWith(
      expect.anything(),
      ['rect-1'],
      options
    )
  })

  it('submits child geometry directly without Group projection', () => {
    const options = { undoable: true } as const

    vi.mocked(core.getElementMetadata).mockClear()
    updateElementProperties(['rect-1'], { width: 45 }, options)
    expect(core.getElementMetadata).toHaveBeenCalledOnce()
    expect(core.getElementData).not.toHaveBeenCalled()

    expect(mocks.projectGroupGeometryPropertyUpdates).not.toHaveBeenCalled()
    expect(mocks.updateElementProperties).toHaveBeenCalledOnce()
    expect(mocks.updateElementProperties).toHaveBeenCalledWith(
      [{ elementId: 'rect-1', values: { width: 45 } }],
      options
    )
    expect(mocks.normalizeGroupsForElements).not.toHaveBeenCalled()
    expect(mocks.runTransaction).toHaveBeenCalledOnce()
  })

  it('projects geometry only when an explicit target is an official Group', () => {
    const options = { undoable: true } as const

    mocks.projectGroupGeometryPropertyUpdates.mockReturnValue([
      {
        elementId: 'group-1',
        values: { x: 10, y: 20, width: 45, height: 40 }
      }
    ])

    updateElementProperties(['group-1'], { width: 45 }, options)

    expect(mocks.projectGroupGeometryPropertyUpdates).toHaveBeenCalledWith(
      expect.anything(),
      [{ elementId: 'group-1', values: { width: 45 } }],
      ['group-1']
    )
    expect(mocks.updateElementProperties).toHaveBeenCalledWith(
      [
        {
          elementId: 'group-1',
          values: { x: 10, y: 20, width: 45, height: 40 }
        }
      ],
      options
    )
  })

  it('submits a non-geometry property request unchanged through one Core call', () => {
    updateElementProperties(['rect-1'], { rotation: 15 })

    expect(mocks.updateElementProperties).toHaveBeenCalledWith(
      [{ elementId: 'rect-1', values: { rotation: 15 } }],
      undefined
    )
    expect(mocks.updateElementProperties).toHaveBeenCalledOnce()
    expect(mocks.projectGroupGeometryPropertyUpdates).not.toHaveBeenCalled()
    expect(mocks.normalizeGroupsForElements).not.toHaveBeenCalled()
  })

  it('does not call Core when explicit Group projection rejects the request', () => {
    mocks.projectGroupGeometryPropertyUpdates.mockImplementationOnce(() => {
      throw new Error('invalid later geometry target')
    })

    expect(() =>
      updateElementProperties(['group-1'], { width: 45 }, { undoable: true })
    ).toThrow(/invalid later geometry target/i)
    expect(mocks.updateElementProperties).not.toHaveBeenCalled()
  })
})

describe('workspace point bounds queries for nested elements', () => {
  beforeEach(() => vi.clearAllMocks())

  it('converts translated and rotated workspace points to element-local bounds', () => {
    mocks.workspaceToElementLocal.mockImplementation(
      (_id: string, point: { x: number; y: number }) => ({
        x: point.y - 200,
        y: 100 - point.x
      })
    )
    expect(elementApis.isPointInsideElement('rect-1', { x: 80, y: 215 })).toBe(
      true
    )
    expect(elementApis.isPointInsideElement('rect-1', { x: 10, y: 20 })).toBe(
      false
    )
    expect(mocks.workspaceToElementLocal).toHaveBeenCalledWith('rect-1', {
      x: 80,
      y: 215
    })
  })

  it('retains local padding and rejects unavailable or non-finite projections', () => {
    mocks.workspaceToElementLocal.mockReturnValue({ x: -2, y: 0 })
    expect(
      elementApis.isPointInsideElement('rect-1', { x: 98, y: 200 }, 3)
    ).toBe(true)
    expect(elementApis.isPointInsideElement('rect-1', { x: 98, y: 200 })).toBe(
      false
    )
    mocks.workspaceToElementLocal.mockReturnValue(null)
    expect(elementApis.isPointInsideElement('rect-1', { x: 10, y: 20 })).toBe(
      false
    )
    mocks.workspaceToElementLocal.mockReturnValue({ x: NaN, y: 0 })
    expect(elementApis.isPointInsideElement('rect-1', { x: 10, y: 20 })).toBe(
      false
    )
    expect(elementApis.isPointInsideElement('missing', { x: 10, y: 20 })).toBe(
      false
    )
  })
})

it('preserves geometry and position outcomes including unchanged and unavailable targets', () => {
  mocks.updateElementProperties.mockReturnValue({
    acceptedIds: ['rect-1'],
    changed: false
  })
  expect(
    elementApis.changeElementGeometry('rect-1', { width: 30 })
  ).toMatchObject({
    acceptedIds: ['rect-1'],
    unavailableIds: [],
    changed: false
  })
  expect(
    elementApis.setElementPositions({
      'rect-1': { x: 10, y: 20 },
      missing: { x: 1, y: 2 }
    })
  ).toMatchObject({
    acceptedIds: ['rect-1'],
    unavailableIds: ['missing'],
    changed: false
  })
  expect(elementApis.setElementPositions({})).toMatchObject({
    acceptedIds: [],
    unavailableIds: [],
    changed: false
  })
  expect(elementApis.setElementLock('missing', true)).toMatchObject({
    acceptedIds: [],
    unavailableIds: ['missing'],
    changed: false
  })
  expect(elementApis.toggleElementLock('missing')).toMatchObject({
    acceptedIds: [],
    unavailableIds: ['missing'],
    changed: false
  })
  expect(elementApis.toggleElementVisible('missing')).toMatchObject({
    acceptedIds: [],
    unavailableIds: ['missing'],
    changed: false
  })
})

it('measures drag admission in CSS pixels without a workspace or zoom lookup', () => {
  const start = { x: 10, y: 30 }

  expect(elementApis.hasMovedBeyondThreshold(start, { x: 12, y: 32 }, 3)).toBe(
    false
  )
  expect(elementApis.hasMovedBeyondThreshold(start, { x: 13, y: 30 }, 3)).toBe(
    true
  )
})

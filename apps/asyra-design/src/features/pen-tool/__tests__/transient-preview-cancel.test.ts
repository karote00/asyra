// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface CapturedSessionDefinition {
  readonly execution?: (snapshot: unknown) => unknown
  readonly session?: {
    readonly onStart?: (snapshot: unknown) => unknown
    readonly onUpdate?: (
      snapshot: unknown,
      state: Record<string, unknown>
    ) => unknown
    readonly onEnd?: (
      snapshot: unknown,
      state: Record<string, unknown>
    ) => unknown
    readonly onCancel?: (
      snapshot: unknown,
      state: Record<string, unknown>
    ) => unknown
  }
}

const mocks = vi.hoisted(() => ({
  path: vi.fn((): string | null => 'vector-1'),
  selection: vi.fn(() => ['vector-1']),
  hit: vi.fn(() => ({ point: null, segment: null })),
  definitions: new Map<string, CapturedSessionDefinition>(),
  commitVectorPreview: vi.fn(),
  discardTransientVectorPreviews: vi.fn(),
  getMousePosInWorkspace: vi.fn(
    (position: { x: number; y: number }) => position
  ),
  getSnapshot: vi.fn(() => ({
    mousePosition: { x: 80, y: 90 }
  })),
  getVectorAnchorPoints: vi.fn(() => [
    {
      id: 'point-a',
      x: 10,
      y: 20,
      type: 'sharp',
      inHandle: null,
      outHandle: null
    },
    {
      id: 'point-b',
      x: 40,
      y: 50,
      type: 'sharp',
      inHandle: null,
      outHandle: null
    }
  ]),
  getVectorAnchorPointById: vi.fn(() => ({
    index: 0,
    point: {
      id: 'point-a',
      kind: 'anchor',
      x: 10,
      y: 20
    }
  })),
  getVectorAnchorPointHandleMode: vi.fn(() => 'none'),
  hasMovedBeyondThreshold: vi.fn(() => true),
  resetCanvasCursor: vi.fn(),
  setPathEditingVectorId: vi.fn(),
  setPathEditingStartNewSubpath: vi.fn(),
  setPathEditingContinuation: vi.fn(),
  selectVectorPoints: vi.fn(),
  selectVectorSegments: vi.fn(),
  setHoveredVectorPoint: vi.fn(),
  setHoveredVectorSegment: vi.fn(),
  setHoveredVectorSegmentInsertPoint: vi.fn(),
  configureSharedDeliverySequence: vi.fn(),
  updateVectorAnchorPointHandles: vi.fn(() => ({
    value: true,
    acceptedIds: ['vector-1'],
    unavailableIds: [],
    changed: true
  })),
  updateVectorAnchorPointHandlePosition: vi.fn(() => ({
    value: true,
    acceptedIds: ['vector-1'],
    unavailableIds: [],
    changed: true
  })),
  updateVectorAnchorPointPosition: vi.fn(() => ({
    value: true,
    acceptedIds: ['vector-1'],
    unavailableIds: [],
    changed: true
  }))
}))

vi.mock('@asyra/core', async (original) => ({
  ...(await original<typeof import('@asyra/core')>()),
  default: {
    defineFeature: (
      name: string,
      _event: unknown,
      definition: CapturedSessionDefinition
    ) => {
      mocks.definitions.set(name, definition)

      return { api: {}, dispose: vi.fn() }
    }
  }
}))

vi.mock('../../../common-apis', () => ({
  sampleVectorEditingHit: mocks.hit,
  cursorApis: {
    setCanvasCursor: vi.fn(),
    resetCanvasCursor: mocks.resetCanvasCursor
  },
  elementApis: {
    getElementType: () => 'vector',

    commitVectorPreview: mocks.commitVectorPreview,
    discardTransientVectorPreviews: mocks.discardTransientVectorPreviews,
    getMousePosInWorkspace: mocks.getMousePosInWorkspace,
    getVectorAnchorPoints: mocks.getVectorAnchorPoints,
    getVectorAnchorPointById: mocks.getVectorAnchorPointById,
    getVectorAnchorPointHandleMode: mocks.getVectorAnchorPointHandleMode,
    hasMovedBeyondThreshold: mocks.hasMovedBeyondThreshold,
    updateVectorAnchorPointHandles: mocks.updateVectorAnchorPointHandles,
    updateVectorAnchorPointHandlePosition:
      mocks.updateVectorAnchorPointHandlePosition,
    updateVectorAnchorPointPosition: mocks.updateVectorAnchorPointPosition
  },
  selectionApis: {
    getSelectedIds: mocks.selection,

    getVectorPointSelectionIds: () => [],

    getVectorSegmentSelectionIds: () => [],

    clearVectorPointSelection: vi.fn(),
    clearVectorSegmentSelection: vi.fn(),
    selectVectorPoints: mocks.selectVectorPoints,
    selectVectorSegments: mocks.selectVectorSegments
  },
  systemContextApis: {
    enterPathEditingMode: vi.fn(),
    getPathEditingVectorId: mocks.path,

    getPathEditingStartNewSubpath: () => false,

    getPathEditingContinuation: () => null,

    getHoveredVectorPoint: () => null,

    getHoveredVectorSegment: () => null,

    getHoveredVectorSegmentInsertPoint: () => null,

    getSnapshot: mocks.getSnapshot,
    setPathEditingVectorId: mocks.setPathEditingVectorId,
    setPathEditingStartNewSubpath: mocks.setPathEditingStartNewSubpath,
    setPathEditingContinuation: mocks.setPathEditingContinuation,
    setHoveredVectorPoint: mocks.setHoveredVectorPoint,
    setHoveredVectorSegment: mocks.setHoveredVectorSegment,
    setHoveredVectorSegmentInsertPoint: mocks.setHoveredVectorSegmentInsertPoint
  },
  transactionApis: {
    configureSharedDeliverySequence: mocks.configureSharedDeliverySequence
  }
}))

import { FeatureNames, PrimaryToolType } from '../../../constants'
import '../feature'

const runtimeBefore = {
  pathEditingVectorId: 'vector-before',
  pathEditingStartNewSubpath: false,
  pathEditingContinuation: null,
  vectorPointSelectionIds: ['vector-before:anchor:anchor'],
  vectorSegmentSelectionIds: [],
  hoveredVectorPoint: null,
  hoveredVectorSegment: null,
  hoveredVectorSegmentInsertPoint: null
}

describe('Pen Tool transient preview cancellation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('leaves the cursor, selection and hover state alone outside path editing', () => {
    mocks.path.mockReturnValueOnce(null).mockReturnValueOnce(null)
    const input = {
      primaryTool: PrimaryToolType.SELECT,
      mousePosition: { x: 30, y: 40 }
    }

    mocks.definitions
      .get(FeatureNames.HOVER_VECTOR_POINT_CURSOR)
      ?.execution?.(input)
    mocks.definitions
      .get(FeatureNames.SELECT_VECTOR_POINT)
      ?.session?.onStart?.(input)
    expect(mocks.selection).not.toHaveBeenCalled()
    expect(mocks.resetCanvasCursor).not.toHaveBeenCalled()
    expect(mocks.setHoveredVectorPoint).not.toHaveBeenCalled()
    expect(mocks.setHoveredVectorSegment).not.toHaveBeenCalled()
    expect(mocks.setHoveredVectorSegmentInsertPoint).not.toHaveBeenCalled()
  })

  it('keeps the active path and its selected point on repeated entry gestures', () => {
    const snapshot = {
      primaryTool: PrimaryToolType.SELECT,
      mousePosition: { x: 40, y: 10 }
    }

    expect(
      mocks.definitions
        .get(FeatureNames.ENTER_PATH_EDITING)
        ?.execution?.(snapshot)
    ).toBeNull()
    expect(
      mocks.definitions
        .get(FeatureNames.ENTER_PATH_EDITING_BY_DOUBLE_CLICK)
        ?.execution?.(snapshot)
    ).toBeNull()
    expect(mocks.selection).not.toHaveBeenCalled()
  })

  it('checks anchors without querying suppressed segment hits on a connected preview', () => {
    mocks.definitions.get(FeatureNames.HOVER_VECTOR_POINT_CURSOR)?.execution?.({
      primaryTool: PrimaryToolType.PEN,
      mousePosition: { x: 80, y: 30 }
    })
    expect(mocks.hit).toHaveBeenCalledOnce()
    expect(mocks.setHoveredVectorPoint).not.toHaveBeenCalled()
    expect(mocks.setHoveredVectorSegment).not.toHaveBeenCalled()
    expect(mocks.setHoveredVectorSegmentInsertPoint).not.toHaveBeenCalled()
    expect(mocks.hit).toHaveBeenCalledWith(
      'vector-1',
      { x: 80, y: 30 },
      { anchorsOnly: true, segments: false }
    )
  })

  it('discards the Pen curve preview before forced rollback cleanup returns', () => {
    const session = mocks.definitions.get(FeatureNames.PEN)?.session

    session?.onCancel?.(
      {},
      {
        elementId: 'pen-vector',
        runtimeBefore
      }
    )

    expect(mocks.discardTransientVectorPreviews).toHaveBeenCalledWith([
      'pen-vector'
    ])
    expect(mocks.selectVectorPoints).toHaveBeenCalledWith(
      runtimeBefore.vectorPointSelectionIds,
      { undoable: false }
    )
    expect(mocks.selectVectorSegments).toHaveBeenCalledWith([], {
      undoable: false
    })
    expect(
      mocks.discardTransientVectorPreviews.mock.invocationCallOrder[0]
    ).toBeLessThan(mocks.setPathEditingVectorId.mock.invocationCallOrder[0])
    expect(
      mocks.discardTransientVectorPreviews.mock.invocationCallOrder[0]
    ).toBeLessThan(mocks.resetCanvasCursor.mock.invocationCallOrder[0])
  })

  it('discards an existing vector point preview before forced rollback cleanup returns', () => {
    const session = mocks.definitions.get(
      FeatureNames.SELECT_VECTOR_POINT
    )?.session

    session?.onCancel?.(
      {},
      {
        dragTarget: {
          elementId: 'selected-vector'
        },
        runtimeBefore
      }
    )

    expect(mocks.discardTransientVectorPreviews).toHaveBeenCalledWith([
      'selected-vector'
    ])
    expect(
      mocks.discardTransientVectorPreviews.mock.invocationCallOrder[0]
    ).toBeLessThan(mocks.setPathEditingVectorId.mock.invocationCallOrder[0])
    expect(
      mocks.discardTransientVectorPreviews.mock.invocationCallOrder[0]
    ).toBeLessThan(mocks.resetCanvasCursor.mock.invocationCallOrder[0])
  })

  it('never fabricates a vector point frame from pointer-up coordinates', () => {
    const session = mocks.definitions.get(
      FeatureNames.SELECT_VECTOR_POINT
    )?.session

    session?.onEnd?.(
      {
        mouseDragStart: { x: 20, y: 30 },
        mousePosition: { x: 51, y: 61 }
      },
      {
        dragTarget: {
          elementId: 'selected-vector',
          pointId: 'point-a',
          index: 0,
          target: 'anchor',
          dragStartWorkspacePos: { x: 20, y: 30 },
          initialTargetPos: { x: 10, y: 20 },
          hasMoved: true
        },
        runtimeBefore
      }
    )

    expect(mocks.updateVectorAnchorPointPosition).not.toHaveBeenCalled()
    expect(mocks.discardTransientVectorPreviews).not.toHaveBeenCalled()
  })

  it('previews existing anchors locally', () => {
    const session = mocks.definitions.get(
      FeatureNames.SELECT_VECTOR_POINT
    )?.session

    session?.onUpdate?.(
      {
        mouseDragStart: { x: 20, y: 30 },
        mousePosition: { x: 50, y: 60 },
        mouseDragging: true
      },
      {
        dragTarget: {
          elementId: 'selected-vector',
          pointId: 'point-a',
          index: 0,
          target: 'anchor',
          dragStartWorkspacePos: { x: 20, y: 30 },
          initialTargetPos: { x: 10, y: 20 },
          hasMoved: false
        },
        runtimeBefore
      }
    )

    expect(mocks.updateVectorAnchorPointPosition).toHaveBeenLastCalledWith(
      'selected-vector',
      'point-a',
      { x: 40, y: 50 },
      {
        undoable: false,
        transientPreview: expect.any(Object),
        skipResult: true
      }
    )
  })

  it('previews vector handles locally', () => {
    const session = mocks.definitions.get(
      FeatureNames.SELECT_VECTOR_POINT
    )?.session

    session?.onUpdate?.(
      {
        mouseDragStart: { x: 20, y: 30 },
        mousePosition: { x: 50, y: 60 },
        mouseDragging: true
      },
      {
        dragTarget: {
          elementId: 'selected-vector',
          pointId: 'point-a',
          index: 0,
          target: 'outHandle',
          dragStartWorkspacePos: { x: 20, y: 30 },
          initialTargetPos: { x: 15, y: 25 },
          hasMoved: false
        },
        runtimeBefore
      }
    )

    expect(
      mocks.updateVectorAnchorPointHandlePosition
    ).toHaveBeenLastCalledWith(
      'selected-vector',
      'point-a',
      'outHandle',
      { x: 45, y: 55 },
      {
        undoable: false,
        transientPreview: expect.any(Object),
        skipResult: true
      }
    )
  })

  it('previews Pen handles and settles them once', () => {
    const session = mocks.definitions.get(FeatureNames.PEN)?.session
    const state = {
      elementId: 'pen-vector',
      pointId: 'point-b',
      connectedPointId: 'point-a',
      connectionSide: 'end',
      autoUpdateConnectedHandleTarget: null,
      hasAppliedCurveFrame: false,
      runtimeBefore
    }

    mocks.getSnapshot.mockReturnValue({ mousePosition: { x: 900, y: 999 } })

    session?.onUpdate?.(
      {
        mouseDragStart: { x: 40, y: 50 },
        mousePosition: { x: 80, y: 90 }
      },
      state
    )

    expect(mocks.getSnapshot).not.toHaveBeenCalled()
    expect(mocks.updateVectorAnchorPointHandles).toHaveBeenNthCalledWith(
      1,
      'pen-vector',
      expect.any(Array),
      {
        undoable: false,
        transientPreview: expect.any(Object),
        skipResult: true
      }
    )

    session?.onUpdate?.(
      {
        mouseDragStart: { x: 40, y: 50 },
        mousePosition: { x: 90, y: 100 }
      },
      state
    )

    expect(mocks.getSnapshot).not.toHaveBeenCalled()
    expect(mocks.getMousePosInWorkspace.mock.calls).toEqual([
      [{ x: 80, y: 90 }],
      [{ x: 90, y: 100 }]
    ])
    expect(mocks.updateVectorAnchorPointHandles).toHaveBeenNthCalledWith(
      2,
      'pen-vector',
      expect.any(Array),
      {
        undoable: false,
        transientPreview: expect.any(Object),
        skipResult: true
      }
    )
    expect(mocks.commitVectorPreview).not.toHaveBeenCalled()
    session?.onEnd?.({ detail: { cancelled: true } }, state)
    expect(mocks.commitVectorPreview).toHaveBeenCalledExactlyOnceWith(
      'pen-vector',
      expect.any(Object)
    )
  })
})

it('uses a known empty vector hover without repeating any point or segment pick on press', () => {
  const session = mocks.definitions.get(
    FeatureNames.SELECT_VECTOR_POINT
  )?.session

  expect(session?.onStart?.({ mousePosition: { x: 3, y: 8 } })).toBeNull()
  expect(mocks.hit).not.toHaveBeenCalled()
})

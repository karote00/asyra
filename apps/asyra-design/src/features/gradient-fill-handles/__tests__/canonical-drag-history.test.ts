// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface CapturedSessionDefinition {
  readonly execution?: (snapshot: unknown) => unknown
  readonly session?: {
    readonly onUpdate?: (
      snapshot: unknown,
      state: Record<string, unknown>
    ) => unknown
    readonly onCancel?: (
      snapshot: unknown,
      state: Record<string, unknown>
    ) => unknown
    readonly onEnd?: (
      snapshot: unknown,
      state: Record<string, unknown>
    ) => unknown
  }
}

const mocks = vi.hoisted(() => ({
  definitions: new Map<string, CapturedSessionDefinition>(),
  getMousePosInWorkspace: vi.fn(
    (position: { x: number; y: number }) => position
  ),
  getCanvasPositionFromClient: vi.fn(
    (position: { x: number; y: number }) => position
  ),
  active: vi.fn(() => ({ elementId: 'element-a', fillId: 'fill-a' })),
  geometry: vi.fn(),
  mode: vi.fn(() => false),
  previewFill: vi.fn(),
  discardPaintPreview: vi.fn(),
  updateFillField: vi.fn()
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
  cursorApis: {
    setCanvasCursor: vi.fn(),
    resetCanvasCursor: vi.fn()
  },
  elementApis: {
    hasMovedBeyondThreshold: () => true,

    getMousePosInWorkspace: mocks.getMousePosInWorkspace
  },
  fillApis: {
    getGradientHandleGeometry: mocks.geometry,
    getCanvasPositionFromClient: mocks.getCanvasPositionFromClient,
    previewFill: mocks.previewFill,
    discardPaintPreview: mocks.discardPaintPreview,
    updateFillField: mocks.updateFillField
  },
  selectionApis: { getSelectedIds: () => ['element-a'] },
  systemContextApis: {
    getActiveGradientFill: mocks.active,
    getPathEditingMode: mocks.mode,
    setHoveredGradientStop: vi.fn(),
    setSelectedGradientHandle: vi.fn(),
    setHoveredGradientHandle: vi.fn()
  }
}))

import { FeatureNames, PrimaryToolType } from '../../../constants'
import '../feature'

const gradient = {
  gradientType: 'linear',
  gradientHandles: [
    { x: 0, y: 0 },
    { x: 1, y: 1 }
  ],
  gradientStops: [
    { position: 0, color: '#ffffff', opacity: 1 },
    { position: 1, color: '#000000', opacity: 1 }
  ],
  metadata: {}
}

describe('Gradient canonical drag History', () => {
  let scheduledFrame: FrameRequestCallback | null

  beforeEach(() => {
    vi.clearAllMocks()
    scheduledFrame = null
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => {
        scheduledFrame = callback

        return 1
      })
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })

  it('resolves paint geometry once per eligible input across both hover participants', () => {
    const handles = mocks.definitions.get(FeatureNames.HOVER_GRADIENT_HANDLE)
    const stops = mocks.definitions.get(FeatureNames.HOVER_GRADIENT_STOP)

    const hover = () => {
      const sample = {
        primaryTool: PrimaryToolType.SELECT,
        mousePosition: { x: 0, y: 0 }
      }

      handles?.execution?.(sample)
      stops?.execution?.(sample)
    }

    mocks.mode.mockReturnValue(true)
    hover()
    expect(mocks.geometry).not.toHaveBeenCalled()
    mocks.mode.mockReturnValue(false)
    mocks.geometry.mockReturnValue({
      fill: { gradient },
      canvasHandles: [
        { x: 0, y: 0 },
        { x: 100, y: 0 }
      ]
    })
    hover()
    expect(mocks.geometry).toHaveBeenCalledOnce()
    mocks.geometry.mockReturnValue(null)
    hover()
    expect(mocks.geometry).toHaveBeenCalledTimes(2)
  })

  it.each(['release', 'interruption', 'discard'])(
    'settles pending local handle samples on %s',
    (finish) => {
      const session = mocks.definitions.get(
        FeatureNames.DRAG_GRADIENT_HANDLE
      )?.session
      const state = {
        elementId: 'element-a',
        fillId: 'fill-a',
        handleIndex: 0,
        dragStartClientPos: { x: 0, y: 0 },
        dragStartWorkspacePos: { x: 0, y: 0 },
        initialGradient: gradient,
        latestGradient: gradient,
        width: 100,
        height: 100,
        pendingWorkspacePos: null,
        rafId: null,
        isDragging: false,
        previousSelectedHandle: null,
        previousHoveredHandle: null
      }

      session?.onUpdate?.(
        {
          mouseDragging: true,
          mousePosition: { x: 25, y: 30 }
        },
        state
      )
      scheduledFrame?.(0)

      expect(mocks.previewFill).toHaveBeenCalledOnce()
      expect(mocks.updateFillField).not.toHaveBeenCalled()
      const lastPreview = state.latestGradient

      session?.onUpdate?.(
        { mouseDragging: true, mousePosition: { x: 50, y: 60 } },
        state
      )
      if (finish === 'discard') {
        session?.onCancel?.({}, state)
        expect(mocks.discardPaintPreview).toHaveBeenCalledExactlyOnceWith([
          'element-a'
        ])
        expect(mocks.updateFillField).not.toHaveBeenCalled()
        expect(state.pendingWorkspacePos).toBeNull()
        expect(state.rafId).toBeNull()

        return
      }

      session?.onEnd?.(
        { detail: { cancelled: finish === 'interruption' } },
        state
      )
      expect(state.latestGradient).not.toEqual(lastPreview)
      expect(mocks.updateFillField).toHaveBeenCalledExactlyOnceWith(
        'element-a',
        'fill-a',
        'gradient',
        state.latestGradient
      )
    }
  )

  it.each(['radial', 'angular', 'diamond'])(
    'preserves the %s display center when dragging the outer handle',
    (gradientType) => {
      const session = mocks.definitions.get(
        FeatureNames.DRAG_GRADIENT_HANDLE
      )?.session
      const initialGradient = { ...gradient, gradientType }
      const state = {
        elementId: 'element-a',
        fillId: 'fill-a',
        handleIndex: 1,
        dragStartClientPos: { x: 0, y: 0 },
        dragStartWorkspacePos: { x: 0, y: 0 },
        initialGradient,
        latestGradient: initialGradient,
        width: 100,
        height: 100,
        pendingWorkspacePos: null,
        rafId: null,
        isDragging: false,
        previousSelectedHandle: null,
        previousHoveredHandle: null
      }

      session?.onUpdate?.(
        { mouseDragging: true, mousePosition: { x: 25, y: 30 } },
        state
      )
      scheduledFrame?.(0)
      const updated = mocks.previewFill.mock.calls[0]?.[2].gradient

      expect(updated.gradientHandles).toEqual([
        { x: -0.25, y: -0.3 },
        { x: 1.25, y: 1.3 }
      ])
      expect(updated.gradientStops).toEqual(initialGradient.gradientStops)
      expect(initialGradient.gradientHandles).toEqual(gradient.gradientHandles)
    }
  )

  it('keeps stop samples local and writes the last gradient once on interruption', () => {
    const session = mocks.definitions.get(
      FeatureNames.DRAG_GRADIENT_STOP
    )?.session
    const state = {
      elementId: 'element-a',
      fillId: 'fill-a',
      stopIndex: 0,
      initialGradient: gradient,
      latestGradient: gradient,
      geometry: {
        fill: { color: '#ffffff', gradient },
        canvasHandles: [
          { x: 0, y: 0 },
          { x: 100, y: 0 }
        ]
      },
      pendingCanvasPos: null,
      rafId: null,
      isDragging: false,
      previousSelectedStop: null,
      previousHoveredStop: null
    }

    session?.onUpdate?.(
      {
        mouseDragging: true,
        mouseDragStart: { x: 0, y: 0 },
        mousePosition: { x: 40, y: 0 }
      },
      state
    )
    scheduledFrame?.(0)

    expect(mocks.previewFill).toHaveBeenCalledOnce()
    expect(mocks.updateFillField).not.toHaveBeenCalled()
    session?.onEnd?.({ detail: { cancelled: true } }, state)
    expect(mocks.updateFillField).toHaveBeenCalledExactlyOnceWith(
      'element-a',
      'fill-a',
      'gradient',
      state.latestGradient
    )
  })
})

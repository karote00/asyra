// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../controllers/selection-hover', () => ({
  updateSelectionHover: mocks.updateSelectionHover
}))
const mocks = vi.hoisted(() => ({
  updateSelectionHover: vi.fn(),
  defineFeature: vi.fn(
    (
      _name: string,
      _event: string,
      definition: {
        api?: Record<string, unknown>
        execution?: (snapshot: unknown) => unknown
      }
    ) => ({
      api: definition.api ?? {},
      dispose: vi.fn()
    })
  ),
  getRenderElementIdAtClientPos: vi.fn(),
  getPathEditingVectorId: vi.fn(),
  isElementLocked: vi.fn(),
  isElementVisible: vi.fn(),
  resolveAtClientPos: vi.fn(),
  resolveCurrent: vi.fn(),
  updateHoveredElementId: vi.fn()
}))

vi.mock('@asyra/core', async (original) => ({
  ...(await original<typeof import('@asyra/core')>()),
  default: { defineFeature: mocks.defineFeature }
}))

vi.mock('../../../common-apis', () => ({
  elementApis: {
    getRenderElementIdAtClientPos: mocks.getRenderElementIdAtClientPos,
    isElementLocked: mocks.isElementLocked,
    isElementVisible: mocks.isElementVisible
  },
  systemContextApis: {
    getPathEditingVectorId: mocks.getPathEditingVectorId,
    updateHoveredElementId: mocks.updateHoveredElementId
  }
}))

vi.mock('../../../controllers/canvas-hierarchy-target', () => ({
  clearCanvasHit: vi.fn(),
  sampleCanvasHit: mocks.getRenderElementIdAtClientPos,
  resolveCanvasHierarchyTargetAtClientPos: mocks.resolveAtClientPos,
  resolveCurrentCanvasHierarchyTarget: mocks.resolveCurrent
}))

import { FeatureNames, PrimaryToolType } from '../../../constants'
import '..'

const getFeatureDefinition = (featureName: string) => {
  const definition = mocks.defineFeature.mock.calls.find(
    ([registeredName]) => registeredName === featureName
  )?.[2]

  if (!definition) {
    throw new Error(`Missing feature definition for "${featureName}"`)
  }

  return definition
}

const hoverElementFeatureDefinition = getFeatureDefinition(
  FeatureNames.HOVER_ELEMENT
)
const hoverElementRenderHoverFeatureDefinition = getFeatureDefinition(
  `${FeatureNames.HOVER_ELEMENT}.render.hover`
)

const renderLeave = getFeatureDefinition(
  `${FeatureNames.HOVER_ELEMENT}.render.leave`
)

describe('canvas hierarchy hover feature', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.updateSelectionHover.mockReturnValue(false)
    mocks.getPathEditingVectorId.mockReturnValue(null)
    mocks.isElementLocked.mockReturnValue(false)
    mocks.isElementVisible.mockReturnValue(true)
  })

  it.each([false, true])(
    'ignores hover and leave from press through drag (dragging %s)',
    (mouseDragging) => {
      for (const feature of [
        hoverElementFeatureDefinition,
        hoverElementRenderHoverFeatureDefinition,
        renderLeave
      ]) {
        expect(
          feature.execution?.({
            mouseDown: true,
            mouseDragging,
            mousePosition: { x: 1, y: 1 },
            detail: { targetKind: 'element', elementId: 'selected' }
          })
        ).toBeNull()
      }

      expect(mocks.getRenderElementIdAtClientPos).not.toHaveBeenCalled()
      expect(mocks.updateHoveredElementId).not.toHaveBeenCalled()
    }
  )

  it('admits the selection box before picking canvas geometry', () => {
    const point = { x: 11, y: 20 }

    mocks.updateSelectionHover.mockReturnValue({ hoveredId: null })
    mocks.getRenderElementIdAtClientPos.mockReturnValue('underneath')
    const snapshot = {
      mousePosition: point,
      primaryTool: PrimaryToolType.SELECT
    }

    expect(hoverElementFeatureDefinition.execution?.(snapshot)).toEqual({
      hoveredId: null
    })
    expect(mocks.getRenderElementIdAtClientPos).not.toHaveBeenCalled()
    expect(mocks.getRenderElementIdAtClientPos).not.toHaveBeenCalled()
    expect(mocks.resolveCurrent).not.toHaveBeenCalled()
    expect(mocks.updateHoveredElementId).toHaveBeenCalledWith(null)

    mocks.updateSelectionHover.mockReturnValue(false)
    mocks.resolveCurrent.mockReturnValue('underneath')
    expect(hoverElementFeatureDefinition.execution?.(snapshot)).toEqual({
      hoveredId: 'underneath'
    })
    expect(mocks.getRenderElementIdAtClientPos).toHaveBeenCalledExactlyOnceWith(
      point
    )
    expect(mocks.resolveCurrent).toHaveBeenCalledOnce()
  })

  it('resolves every pointer move from the current Render hit and modifier snapshot', () => {
    const snapshot = {
      mouseDragging: false,
      mousePosition: { x: 10, y: 20 },
      keyMeta: true,
      keyCtrl: false
    }

    mocks.getRenderElementIdAtClientPos.mockReturnValue('nested-leaf')
    mocks.resolveCurrent.mockReturnValue('nested-leaf')

    expect(
      hoverElementFeatureDefinition.execution?.(snapshot as never)
    ).toEqual({
      hoveredId: 'nested-leaf'
    })
    expect(mocks.getRenderElementIdAtClientPos).toHaveBeenCalledWith(
      snapshot.mousePosition
    )
    expect(mocks.resolveCurrent).toHaveBeenCalledWith('nested-leaf', snapshot)
    expect(mocks.updateHoveredElementId).toHaveBeenCalledWith('nested-leaf')
    expect(mocks.isElementLocked).not.toHaveBeenCalled()
    expect(mocks.isElementVisible).not.toHaveBeenCalled()
  })

  it('keeps a pointer move on another element outside the active path-editing target', () => {
    const snapshot = {
      mouseDragging: false,
      mousePosition: { x: 10, y: 20 },
      keyMeta: false,
      keyCtrl: false
    }

    mocks.getRenderElementIdAtClientPos.mockReturnValue('rectangle-1')
    mocks.getPathEditingVectorId.mockReturnValue('vector-1')

    expect(
      hoverElementFeatureDefinition.execution?.(snapshot as never)
    ).toEqual({
      hoveredId: null
    })
    expect(mocks.getRenderElementIdAtClientPos).not.toHaveBeenCalled()
    expect(mocks.resolveCurrent).not.toHaveBeenCalled()
    expect(mocks.updateHoveredElementId).toHaveBeenCalledWith(null)
  })

  it('resolves a Render hover payload before publishing canonical hover state', () => {
    const snapshot = {
      mouseDragging: false,
      keyMeta: false,
      keyCtrl: false,
      detail: {
        targetKind: 'element',
        elementId: 'nested-leaf'
      }
    }

    mocks.resolveCurrent.mockReturnValue('group-1')

    expect(
      hoverElementRenderHoverFeatureDefinition.execution?.(snapshot as never)
    ).toEqual({ hoveredId: 'group-1' })
    expect(mocks.resolveCurrent).toHaveBeenCalledWith('nested-leaf', snapshot)
    expect(mocks.updateHoveredElementId).toHaveBeenCalledWith('group-1')
  })

  it('clears hover when canonical hierarchy resolution rejects the raw hit', () => {
    mocks.resolveCurrent.mockReturnValue(null)

    expect(
      hoverElementRenderHoverFeatureDefinition.execution?.({
        mouseDragging: false,
        detail: {
          targetKind: 'element',
          elementId: 'nested-leaf'
        }
      } as never)
    ).toEqual({ hoveredId: null })
    expect(mocks.updateHoveredElementId).toHaveBeenCalledWith(null)
  })
})

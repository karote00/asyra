// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clearAreaSelection: vi.fn(),
  defineFeature: vi.fn(
    (
      _name: string,
      _event: string,
      definition: {
        api?: Record<string, unknown>
        session?: {
          onStart: (snapshot: unknown) => unknown
          onUpdate: (snapshot: unknown, state: unknown) => void
          onEnd: (snapshot: unknown, state: unknown) => void
          onCancel: () => void
        }
      }
    ) => ({
      api: definition.api ?? {},
      dispose: vi.fn()
    })
  ),
  getElementIdAtClientPos: vi.fn(),
  getElementIdsInBounds: vi.fn<() => string[]>(),
  getSelectedIds: vi.fn<() => string[]>(),
  getMousePosInWorkspace: vi.fn(),
  getPathEditingMode: vi.fn(),
  isElementLocked: vi.fn(),
  isElementVisible: vi.fn(),
  resolveAtClientPos: vi.fn(),
  runTransaction: vi.fn((operation: () => unknown) => operation()),
  selectElements: vi.fn()
}))

vi.mock('@asyra/core', async (original) => ({
  ...(await original<typeof import('@asyra/core')>()),
  default: { defineFeature: mocks.defineFeature }
}))

vi.mock('../../../common-apis', () => ({
  elementApis: {
    getElementIdAtClientPos: mocks.getElementIdAtClientPos,
    getElementIdsInBounds: mocks.getElementIdsInBounds,
    getMousePosInWorkspace: mocks.getMousePosInWorkspace,

    hasMovedBeyondThreshold: () => true,

    isElementLocked: mocks.isElementLocked,
    isElementVisible: mocks.isElementVisible
  },
  selectionApis: {
    clearSelection: vi.fn(),
    getSelectedIds: mocks.getSelectedIds,
    selectElements: mocks.selectElements,
    toggleSelection: vi.fn()
  },
  systemContextApis: {
    clearAreaSelection: mocks.clearAreaSelection,
    exitPathEditingMode: vi.fn(),
    getPathEditingMode: mocks.getPathEditingMode,
    getPathEditingVectorId: vi.fn(),
    setAreaSelection: vi.fn()
  },
  transactionApis: {
    runTransaction: mocks.runTransaction
  }
}))

vi.mock('../../../controllers/canvas-hierarchy-target', () => ({
  resolveCanvasHierarchyTargetAtClientPos: mocks.resolveAtClientPos
}))

import { FeatureNames, PrimaryToolType } from '../../../constants'
import '../feature'

const startSnapshot = {
  primaryTool: PrimaryToolType.SELECT,
  mousePosition: { x: 10, y: 20 },
  mouseDown: true,
  keyShift: false
}

const selectionSession = mocks.defineFeature.mock.calls.find(
  ([featureName]) => featureName === FeatureNames.SELECTION
)?.[2].session

if (!selectionSession) {
  throw new Error('Missing selection feature session')
}

describe('selection canvas hierarchy target handoff', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.resolveAtClientPos.mockReturnValue(null)
    mocks.getSelectedIds.mockReturnValue([])
    mocks.getPathEditingMode.mockReturnValue(false)
    mocks.getMousePosInWorkspace.mockReturnValue({ x: 10, y: 20 })
    mocks.isElementLocked.mockReturnValue(false)
    mocks.isElementVisible.mockReturnValue(true)
  })

  it('selects the shared resolved target without using the legacy raw fallback', () => {
    mocks.resolveAtClientPos.mockReturnValue('group-1')

    expect(selectionSession.onStart(startSnapshot)).toEqual({
      mode: 'click'
    })
    expect(mocks.resolveAtClientPos).toHaveBeenCalledWith(startSnapshot)
    expect(mocks.selectElements).toHaveBeenCalledWith(['group-1'])
    expect(mocks.getElementIdAtClientPos).not.toHaveBeenCalled()
  })

  it('does not select a rejected cross-parent raw hit', () => {
    mocks.resolveAtClientPos.mockReturnValue(null)

    expect(selectionSession.onStart(startSnapshot)).toMatchObject({
      mode: 'area'
    })
    expect(mocks.selectElements).not.toHaveBeenCalled()
    expect(mocks.getElementIdAtClientPos).not.toHaveBeenCalled()
  })

  it('toggles live and final hits against one snapshot and excludes locked and hidden IDs', () => {
    mocks.getSelectedIds.mockReturnValue(['keep', 'toggle'])
    mocks.getElementIdsInBounds.mockReturnValue([
      'toggle',
      'new',
      'locked',
      'hidden'
    ])
    mocks.isElementLocked.mockImplementation((id) => id === 'locked')
    mocks.isElementVisible.mockImplementation((id) => id !== 'hidden')
    const state = selectionSession.onStart({ ...startSnapshot, keyShift: true })
    const drag = { ...startSnapshot, mouseDragging: true }

    mocks.getMousePosInWorkspace.mockReturnValue({ x: 2, y: 4 })
    selectionSession.onUpdate(drag, state)
    selectionSession.onUpdate(drag, state)
    expect(mocks.getElementIdsInBounds).toHaveBeenCalledWith({
      x: 2,
      y: 4,
      width: 8,
      height: 16
    })
    for (const call of [1, 2]) {
      expect(mocks.selectElements).toHaveBeenNthCalledWith(
        call,
        ['keep', 'new'],
        {
          undoable: false,
          sharedDelivery: 'immediate'
        }
      )
    }

    mocks.getElementIdsInBounds.mockReturnValue(['last'])
    selectionSession.onEnd(drag, state)
    expect(mocks.selectElements).toHaveBeenLastCalledWith([
      'keep',
      'toggle',
      'last'
    ])
    expect(mocks.getSelectedIds).toHaveBeenCalledOnce()
    expect(mocks.getElementIdsInBounds).toHaveBeenCalledTimes(3)
    expect(mocks.runTransaction).toHaveBeenCalledOnce()
  })

  it('keeps the last live selection without turning an interruption into a click or a second area query', () => {
    const interrupted = { ...startSnapshot, detail: { cancelled: true } }
    const before = selectionSession.onStart(startSnapshot)

    selectionSession.onEnd(interrupted, before)
    expect(mocks.selectElements).not.toHaveBeenCalled()
    const state = selectionSession.onStart(startSnapshot)

    mocks.getElementIdsInBounds.mockReturnValue(['held'])
    selectionSession.onUpdate({ ...startSnapshot, mouseDragging: true }, state)
    selectionSession.onEnd(interrupted, state)
    expect(mocks.getElementIdsInBounds).toHaveBeenCalledOnce()
    expect(mocks.selectElements).toHaveBeenCalledOnce()
    expect(mocks.selectElements.mock.calls[0][0]).toEqual(['held'])
  })

  it('clears a cancelled preview and starts a fresh replacement gesture', () => {
    mocks.getSelectedIds.mockReturnValue(['original'])
    mocks.getElementIdsInBounds.mockReturnValue(['hit'])
    const state = selectionSession.onStart({ ...startSnapshot, keyShift: true })

    selectionSession.onUpdate({ ...startSnapshot, mouseDragging: true }, state)
    mocks.clearAreaSelection.mockClear()
    selectionSession.onCancel()
    expect(mocks.clearAreaSelection).toHaveBeenCalledOnce()
    expect(mocks.runTransaction).not.toHaveBeenCalled()
    const next = selectionSession.onStart(startSnapshot)

    selectionSession.onUpdate({ ...startSnapshot, mouseDragging: true }, next)
    selectionSession.onEnd(startSnapshot, next)
    expect(mocks.selectElements).toHaveBeenLastCalledWith(['hit'])
  })
})

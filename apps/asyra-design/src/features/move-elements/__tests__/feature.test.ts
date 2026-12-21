// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  configureSharedDeliverySequence: vi.fn(),
  defineFeature: vi.fn(
    (
      _name: string,
      _event: string,
      definition: { api?: Record<string, unknown> }
    ) => ({
      api: definition.api ?? {},
      dispose: vi.fn()
    })
  ),
  getElementClientBounds: vi.fn(),
  getElementIdAtClientPos: vi.fn(),
  hasRemoteEditors: vi.fn(),
  releaseDelivery: vi.fn(),
  shared: vi.fn(),
  commit: vi.fn(),
  preview: vi.fn(),
  targets: vi.fn(),
  hasMovedBeyondThreshold: vi.fn(),
  getMousePosInWorkspace: vi.fn(),
  getPathEditingMode: vi.fn(),
  getSelectedIds: vi.fn(),
  isElementLocked: vi.fn(),
  isElementVisible: vi.fn(),
  normalizeGroupGeometryForElements: vi.fn(),
  resolveAtClientPos: vi.fn(),
  runTransaction: vi.fn((operation: () => unknown) => operation()),
  selectElements: vi.fn()
}))

vi.mock('@asyra/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@asyra/core')>()),
  defineFeature: mocks.defineFeature
}))

vi.mock('../../../common-apis', () => ({
  elementApis: {
    getElementClientBounds: mocks.getElementClientBounds,
    getElementIdAtClientPos: mocks.getElementIdAtClientPos,

    getMousePosInWorkspace: mocks.getMousePosInWorkspace,
    hasMovedBeyondThreshold: mocks.hasMovedBeyondThreshold,
    isElementLocked: mocks.isElementLocked,
    isElementVisible: mocks.isElementVisible,
    normalizeGroupGeometryForElements: mocks.normalizeGroupGeometryForElements,
    setElementPositions: vi.fn()
  },
  movementApis: {
    targets: mocks.targets,
    preview: mocks.preview,
    commit: mocks.commit,
    hasRemoteEditors: mocks.hasRemoteEditors,

    observeSharedDelivery: (onShared: () => void) => {
      mocks.shared.mockImplementation(onShared)

      return mocks.releaseDelivery
    }
  },
  selectionApis: {
    getSelectedIds: mocks.getSelectedIds,
    selectElements: mocks.selectElements
  },
  systemContextApis: {
    getPathEditingMode: mocks.getPathEditingMode
  },
  transactionApis: {
    configureSharedDeliverySequence: mocks.configureSharedDeliverySequence,
    runTransaction: mocks.runTransaction
  }
}))

vi.mock('../../../controllers/canvas-hierarchy-target', () => ({
  resolveCanvasHierarchyTargetAtClientPos: mocks.resolveAtClientPos
}))

import { PrimaryToolType } from '../../../constants'
import { moveElementsSession } from '../feature'

const startSnapshot = {
  primaryTool: PrimaryToolType.SELECT,
  mousePosition: { x: 10, y: 20 },
  keyShift: false
}

describe('move canvas hierarchy target handoff', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getPathEditingMode.mockReturnValue(false)
    mocks.getMousePosInWorkspace.mockReturnValue({ x: 10, y: 20 })
    mocks.getSelectedIds.mockReturnValue(['selected'])
    mocks.getElementClientBounds.mockReturnValue({
      x: 100,
      y: 100,
      width: 20,
      height: 20
    })
    mocks.targets.mockImplementation((ids: string[]) =>
      ids.map((elementId) => ({
        elementId,
        authored: { x: 30, y: 40 },
        presented: { x: 30, y: 40 }
      }))
    )
    mocks.hasRemoteEditors.mockReturnValue(false)
    mocks.hasMovedBeyondThreshold.mockReturnValue(true)
    mocks.isElementLocked.mockReturnValue(false)
    mocks.isElementVisible.mockReturnValue(true)
  })

  it('does not change shared delivery when the move session is rejected', () => {
    expect(
      moveElementsSession.onStart?.({
        ...startSnapshot,
        primaryTool: PrimaryToolType.RECTANGLE
      } as never)
    ).toBeNull()
    expect(mocks.configureSharedDeliverySequence).not.toHaveBeenCalled()
  })

  it('starts from the shared resolved target without using the legacy raw fallback', () => {
    mocks.resolveAtClientPos.mockReturnValue('group-1')

    expect(moveElementsSession.onStart?.(startSnapshot as never)).toMatchObject(
      {
        targets: [{ elementId: 'group-1', authored: { x: 30, y: 40 } }],
        startedFromSelectionBounds: false
      }
    )
    expect(mocks.resolveAtClientPos).toHaveBeenCalledWith(startSnapshot)
    expect(mocks.selectElements).toHaveBeenCalledWith(['group-1'], {
      undoable: false
    })
    expect(mocks.configureSharedDeliverySequence).not.toHaveBeenCalled()
    expect(mocks.getElementIdAtClientPos).not.toHaveBeenCalled()
  })

  it('drags the current nested selection before Group hover resolution', () => {
    const snapshot = {
      ...startSnapshot,
      mouseDragStart: { x: 110, y: 110 },
      mousePosition: { x: 160, y: 160 }
    }

    mocks.getMousePosInWorkspace.mockReturnValue({ x: 410, y: 510 })
    mocks.resolveAtClientPos.mockReturnValue('outer-group')

    expect(moveElementsSession.onStart?.(snapshot as never)).toMatchObject({
      targets: [{ elementId: 'selected', authored: { x: 30, y: 40 } }],
      startedFromSelectionBounds: true
    })
    expect(mocks.getElementClientBounds).toHaveBeenCalledWith('selected')
    expect(mocks.getMousePosInWorkspace).toHaveBeenCalledWith({
      x: 110,
      y: 110
    })
    expect(mocks.resolveAtClientPos).not.toHaveBeenCalled()
    expect(mocks.selectElements).not.toHaveBeenCalled()
  })

  it('stops projecting bounds once containment is proven without dropping later targets', () => {
    mocks.getSelectedIds.mockReturnValue(['a', 'b', 'c'])
    const pressed = { ...startSnapshot, mouseDragStart: { x: 110, y: 110 } }

    moveElementsSession.onStart?.(pressed as never)
    expect(mocks.getElementClientBounds.mock.calls.flat()).toEqual(['a'])
    expect(mocks.targets).toHaveBeenCalledWith(['a', 'b', 'c'])

    mocks.getElementClientBounds.mockClear()
    mocks.getElementClientBounds.mockReturnValueOnce(null)
    moveElementsSession.onStart?.(pressed as never)
    expect(mocks.getElementClientBounds.mock.calls.flat()).toEqual(['a', 'b'])
  })

  it('drags a multi-selection from the gap inside its projected selection box', () => {
    const snapshot = {
      ...startSnapshot,
      mouseDragStart: { x: 50, y: 5 },
      mousePosition: { x: 52, y: 5 }
    }

    mocks.getSelectedIds.mockReturnValue(['selected-a', 'selected-b', 'locked'])
    mocks.isElementLocked.mockImplementation((id: string) => id === 'locked')
    mocks.getElementClientBounds.mockImplementation((elementId: string) =>
      elementId === 'selected-a'
        ? { x: 0, y: 0, width: 10, height: 10 }
        : { x: 100, y: 0, width: 10, height: 10 }
    )
    mocks.resolveAtClientPos.mockReturnValue('outer-group')

    expect(moveElementsSession.onStart?.(snapshot as never)).toMatchObject({
      targets: [{ elementId: 'selected-a' }, { elementId: 'selected-b' }],
      startedFromSelectionBounds: true
    })
    expect(mocks.resolveAtClientPos).not.toHaveBeenCalled()
    expect(mocks.selectElements).not.toHaveBeenCalled()
    expect(mocks.isElementLocked.mock.calls.flat()).toEqual([
      'selected-a',
      'selected-b',
      'locked'
    ])
    expect(mocks.getElementClientBounds).toHaveBeenCalledTimes(2)
  })

  it('does not select or move a rejected cross-parent raw hit', () => {
    mocks.resolveAtClientPos.mockReturnValue(null)

    expect(moveElementsSession.onStart?.(startSnapshot as never)).toBeNull()
    expect(mocks.selectElements).not.toHaveBeenCalled()
    expect(mocks.getElementIdAtClientPos).not.toHaveBeenCalled()
  })

  it('uses the same resolver when a selection-bounds click settles', () => {
    mocks.resolveAtClientPos.mockReturnValue('rect-2b')

    moveElementsSession.onEnd?.(startSnapshot as never, {
      dragStartWorkspacePos: { x: 10, y: 20 },
      targets: mocks.targets(['selected']),
      latest: null,
      startedFromSelectionBounds: true
    })

    expect(mocks.resolveAtClientPos).toHaveBeenCalledWith(startSnapshot)
    expect(mocks.selectElements).toHaveBeenCalledWith(['rect-2b'])
    expect(mocks.getElementIdAtClientPos).not.toHaveBeenCalled()
  })

  it('does not normalize ancestor Groups after the final child position', () => {
    mocks.getMousePosInWorkspace.mockReturnValue({ x: 20, y: 30 })

    moveElementsSession.onEnd?.(startSnapshot as never, {
      dragStartWorkspacePos: { x: 10, y: 20 },
      targets: mocks.targets(['selected']),
      latest: { x: 20, y: 30 },
      startedFromSelectionBounds: true
    })

    expect(mocks.normalizeGroupGeometryForElements).not.toHaveBeenCalled()
  })

  function beginMove() {
    mocks.getMousePosInWorkspace.mockImplementation((point) => point)
    mocks.getElementClientBounds.mockReturnValue({
      x: 0,
      y: 0,
      width: 100,
      height: 100
    })
    const state = moveElementsSession.onStart(startSnapshot as never)

    if (!state) {
      throw new Error('Expected move session')
    }

    const point = (x: number, y: number) =>
      ({
        ...startSnapshot,
        mouseDragging: true,
        mousePosition: { x, y }
      }) as never

    return {
      update: (x: number, y: number) =>
        moveElementsSession.onUpdate(point(x, y), state),

      end: (x: number, y: number) =>
        moveElementsSession.onEnd(point(x, y), state),

      cancel: () => moveElementsSession.onCancel(point(0, 0), state)
    }
  }

  it('resolves unlocked targets once and previews only changed axes before writing the net displacement', () => {
    mocks.getSelectedIds.mockReturnValue(['selected', 'locked'])
    mocks.isElementLocked.mockImplementation((id) => id === 'locked')
    const drag = beginMove()

    drag.update(15, 28)
    drag.update(15, 28)
    drag.update(15, 24)
    expect(mocks.targets.mock.calls).toEqual([[['selected']]])
    expect(mocks.preview.mock.calls).toEqual([
      [[{ elementId: 'selected', values: { x: 35, y: 48 } }]],
      [[{ elementId: 'selected', values: { y: 44 } }]]
    ])
    expect(mocks.commit).not.toHaveBeenCalled()
    drag.end(15, 25)
    expect(mocks.commit.mock.calls).toEqual([
      [[{ elementId: 'selected', values: { x: 35, y: 45 } }]]
    ])
  })

  it.each(['cancel', 'reject', 'return'] as const)(
    'restores the displaced computed override on %s',
    (reason) => {
      mocks.targets.mockReturnValueOnce([
        {
          elementId: 'selected',
          authored: { x: 30, y: 40 },
          presented: { x: 55, y: 90 }
        }
      ])
      const drag = beginMove()

      drag.update(15, 20)
      expect(mocks.preview).toHaveBeenCalledWith([
        { elementId: 'selected', values: { x: 35 } }
      ])
      if (reason === 'cancel') {
        drag.cancel()
      } else if (reason === 'reject') {
        mocks.commit.mockImplementationOnce(() => {
          throw new Error('rejected')
        })
        expect(() => drag.end(16, 20)).toThrow('rejected')
      } else {
        mocks.hasMovedBeyondThreshold.mockReturnValue(false)
        drag.update(10, 20)
        drag.end(10, 20)
      }

      expect(mocks.preview).toHaveBeenLastCalledWith([
        { elementId: 'selected', values: { x: 55 } }
      ])
      expect(mocks.commit).toHaveBeenCalledTimes(reason === 'reject' ? 1 : 0)
    }
  )

  it('presents and commits release-only movement beyond the threshold', () => {
    const drag = beginMove()

    drag.end(35, 20)
    expect(mocks.preview).toHaveBeenCalledExactlyOnceWith([
      { elementId: 'selected', values: { x: 55 } }
    ])
    expect(mocks.commit).toHaveBeenCalledExactlyOnceWith([
      { elementId: 'selected', values: { x: 55 } }
    ])
  })

  it('presents a distinct release once and commits the retained net changes', () => {
    const drag = beginMove()

    drag.update(15, 28)
    drag.end(10, 29)
    expect(mocks.preview).toHaveBeenCalledTimes(2)
    expect(mocks.preview).toHaveBeenLastCalledWith([
      { elementId: 'selected', values: { x: 30, y: 49 } }
    ])
    expect(mocks.commit).toHaveBeenCalledExactlyOnceWith([
      { elementId: 'selected', values: { y: 49 } }
    ])
  })

  it('keeps every preview independent of presence', () => {
    const drag = beginMove()

    for (let x = 20; x < 30; x++) {
      drag.update(x, 30)
    }

    drag.end(30, 30)
    expect(mocks.hasRemoteEditors).not.toHaveBeenCalled()
    expect(mocks.releaseDelivery).not.toHaveBeenCalled()
  })

  it('keeps net displacement local until release even when a peer joins', () => {
    const drag = beginMove()

    drag.update(15, 20)
    mocks.shared()
    drag.update(15, 25)
    drag.update(15, 20)
    expect(mocks.commit).not.toHaveBeenCalled()
    expect(mocks.preview).toHaveBeenCalledTimes(3)
    drag.end(15, 20)
    expect(mocks.commit.mock.calls.map(([rows]) => rows)).toEqual([
      [{ elementId: 'selected', values: { x: 35 } }]
    ])
  })
})

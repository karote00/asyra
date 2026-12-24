// @vitest-environment node
import type { ComputedUpdateBatch } from '@asyra/scene-tree'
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
  getUIProperty: vi.fn(),
  getElementClientBounds: vi.fn(),
  contains: vi.fn(),
  getElementIdAtClientPos: vi.fn(),
  hasRemoteEditors: vi.fn(),
  releaseDelivery: vi.fn(),
  shared: vi.fn(),
  commit: vi.fn(),
  preview: vi.fn(),
  live: new Map<string, Record<string, number>>(),
  captureBatch: vi.fn(),
  origins: vi.fn(),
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

vi.mock('@asyra/core', async (original) => ({
  ...(await original<typeof import('@asyra/core')>()),
  default: { defineFeature: mocks.defineFeature }
}))

vi.mock('@asyra/preset', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@asyra/preset')>()),
  isPointInSelectionOverlay: mocks.contains
}))

vi.mock('../../../contexts', () => ({
  default: {
    getUIProperty: mocks.getUIProperty,

    syncComputedToProperty: (ids: readonly string[], keys: readonly string[]) =>
      mocks.commit(
        ids.map((elementId) => ({
          elementId,
          values: Object.fromEntries(
            keys.map((key) => [key, mocks.live.get(elementId)?.[key]])
          )
        }))
      )
  }
}))

vi.mock('../../../common-apis', async () => ({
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
    origins: mocks.origins,

    preview(batch: ComputedUpdateBatch) {
      mocks.captureBatch(batch)
      // Consume the numeric sample synchronously, as the renderer does.
      const rows = batch.elementIds.map((elementId, i) => ({
        elementId,
        values: Object.fromEntries(
          batch.fields.map((f) => [f.key, f.values[i]])
        )
      }))

      for (const { elementId, values } of rows) {
        mocks.live.set(elementId, { ...mocks.live.get(elementId), ...values })
      }

      mocks.preview(rows)
    },

    commit: (await import('../../../common-apis/movement')).movementApis.commit,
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

const membership = vi.hoisted(() => new WeakMap<string[], Set<string>>())

vi.mock('../../../controllers/element-selection', () => ({
  selectedElements: () => {
    const ids = mocks.getSelectedIds()

    if (!membership.has(ids)) {
      membership.set(ids, new Set(ids))
    }

    return membership.get(ids)
  }
}))

vi.mock('../../../controllers/canvas-hierarchy-target', () => ({
  resolveCanvasHierarchyTargetAtClientPos: mocks.resolveAtClientPos
}))

import { PrimaryToolType } from '../../../constants'
import { updateSelectionHover } from '../../../controllers/selection-hover'
import { moveElementsSession } from '../feature'

const startSnapshot = {
  primaryTool: PrimaryToolType.SELECT,
  mousePosition: { x: 10, y: 20 },
  keyShift: false
}

describe('move canvas hierarchy target handoff', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.live.clear()
    mocks.contains.mockReturnValue(true)
    mocks.getPathEditingMode.mockReturnValue(false)
    mocks.getMousePosInWorkspace.mockReturnValue({ x: 10, y: 20 })
    mocks.getSelectedIds.mockReturnValue(['selected'])
    mocks.origins.mockImplementation((ids: string[]) => [
      new Float64Array(ids.length).fill(30),
      new Float64Array(ids.length).fill(40)
    ])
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

    expect(
      moveElementsSession.onStart?.({
        ...startSnapshot,
        hoveredElementId: 'group-1'
      } as never)
    ).toMatchObject({
      latest: null,
      startedFromSelectionBounds: false
    })
    expect(mocks.resolveAtClientPos).not.toHaveBeenCalled()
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

    mocks.contains.mockReturnValue(true)
    updateSelectionHover(snapshot.mouseDragStart, true)

    expect(moveElementsSession.onStart?.(snapshot as never)).toMatchObject({
      latest: null,
      startedFromSelectionBounds: true
    })
    expect(mocks.getUIProperty).not.toHaveBeenCalled()
    expect(mocks.contains).toHaveBeenCalledOnce()
    expect(mocks.getElementClientBounds).not.toHaveBeenCalled()
    expect(mocks.getMousePosInWorkspace).not.toHaveBeenCalled()
    expect(mocks.origins).not.toHaveBeenCalled()
    expect(mocks.resolveAtClientPos).not.toHaveBeenCalled()
    expect(mocks.selectElements).not.toHaveBeenCalled()
  })

  it('stops on an admitted hover without dropping members or querying geometry during drag', () => {
    mocks.getSelectedIds.mockReturnValue(['a', 'b', 'c'])
    const pressed = { ...startSnapshot, mouseDragStart: { x: 110, y: 110 } }

    mocks.contains.mockReturnValue(true)
    updateSelectionHover(pressed.mouseDragStart, true)
    expect(mocks.contains).toHaveBeenCalledOnce()
    expect(mocks.getElementClientBounds).not.toHaveBeenCalled()
    mocks.getElementClientBounds.mockClear()
    const state = moveElementsSession.onStart(pressed as never)

    expect(mocks.origins).not.toHaveBeenCalled()
    if (!state) {
      throw Error('Expected admitted selection')
    }

    mocks.getMousePosInWorkspace.mockImplementation((p) => p)
    moveElementsSession.onUpdate(
      {
        ...pressed,
        mouseDragging: true,
        mousePosition: { x: 150, y: 110 }
      } as never,
      state
    )
    expect(mocks.getElementClientBounds).not.toHaveBeenCalled()
    expect(mocks.origins).toHaveBeenCalledWith(['a', 'b', 'c'])

    mocks.contains.mockReturnValue(false)
    updateSelectionHover(pressed.mouseDragStart, true)
    expect(moveElementsSession.onStart(pressed as never)).toBeNull()
    expect(mocks.contains).toHaveBeenCalledTimes(2)
    expect(mocks.getElementClientBounds).not.toHaveBeenCalled()
  })

  it('rechecks a stationary pointer against changed bounds and rejects missing coordinates', () => {
    const point = startSnapshot.mousePosition

    mocks.contains.mockReturnValue(true)
    updateSelectionHover(point, true)
    expect(moveElementsSession.onStart(startSnapshot as never)).toMatchObject({
      startedFromSelectionBounds: true
    })
    mocks.contains.mockReturnValue(false)
    updateSelectionHover(point, true)
    expect(moveElementsSession.onStart(startSnapshot as never)).toBeNull()
    mocks.contains.mockReturnValue(true)
    updateSelectionHover(point, true)
    mocks.contains.mockReturnValueOnce(false)
    updateSelectionHover(point, true)
    expect(moveElementsSession.onStart(startSnapshot as never)).toBeNull()
    expect(mocks.contains).toHaveBeenCalledTimes(4)
    expect(mocks.getElementClientBounds).not.toHaveBeenCalled()
  })

  it('does not transfer a gap hover to a replacement selection of the same size', () => {
    mocks.getSelectedIds.mockReturnValue(['a', 'b'])
    updateSelectionHover(startSnapshot.mousePosition, true)
    mocks.getSelectedIds.mockReturnValue(['c', 'd'])
    expect(moveElementsSession.onStart(startSnapshot as never)).toBeNull()
    expect(mocks.contains).toHaveBeenCalledOnce()
    expect(mocks.getElementClientBounds).not.toHaveBeenCalled()
  })

  it('drags a multi-selection from the gap inside its selection box', () => {
    const snapshot = {
      ...startSnapshot,
      mouseDragStart: { x: 50, y: 5 },
      mousePosition: { x: 52, y: 5 }
    }

    mocks.getSelectedIds.mockReturnValue(['selected-a', 'selected-b', 'locked'])
    mocks.isElementLocked.mockImplementation((id: string) => id === 'locked')
    updateSelectionHover(snapshot.mouseDragStart, true)

    expect(moveElementsSession.onStart?.(snapshot as never)).toMatchObject({
      latest: null,
      startedFromSelectionBounds: true
    })
    expect(mocks.resolveAtClientPos).not.toHaveBeenCalled()
    expect(mocks.selectElements).not.toHaveBeenCalled()
    expect(mocks.contains).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      snapshot.mouseDragStart
    )
    expect(mocks.getElementClientBounds).not.toHaveBeenCalled()
  })

  it.each(['selected-a', null])(
    'resolves a box-only click once, after release (%s)',
    (id) => {
      mocks.getSelectedIds.mockReturnValue(['selected-a', 'selected-b'])
      mocks.hasMovedBeyondThreshold.mockReturnValue(false)
      mocks.resolveAtClientPos.mockReturnValue(id)
      updateSelectionHover(startSnapshot.mousePosition, true)
      const state = moveElementsSession.onStart(startSnapshot as never)

      expect(mocks.resolveAtClientPos).not.toHaveBeenCalled()
      if (!state) {
        throw Error('Expected a selection-box press')
      }

      moveElementsSession.onEnd(startSnapshot as never, state)
      expect(mocks.resolveAtClientPos).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ mousePosition: startSnapshot.mousePosition })
      )
      expect(mocks.selectElements).toHaveBeenCalledExactlyOnceWith(
        id ? [id] : []
      )
    }
  )

  it('does not select or move a rejected cross-parent raw hit', () => {
    mocks.resolveAtClientPos.mockReturnValue(null)

    expect(moveElementsSession.onStart?.(startSnapshot as never)).toBeNull()
    expect(mocks.resolveAtClientPos).not.toHaveBeenCalled()
    expect(mocks.getElementClientBounds).not.toHaveBeenCalled()
    expect(mocks.selectElements).not.toHaveBeenCalled()
    expect(mocks.getElementIdAtClientPos).not.toHaveBeenCalled()
  })

  it('reuses the admitted hover when a selection-bounds click settles', () => {
    mocks.hasMovedBeyondThreshold.mockReturnValue(false)
    mocks.resolveAtClientPos.mockReturnValue('rect-2b')

    moveElementsSession.onEnd?.(startSnapshot as never, {
      dragStartWorkspacePos: { x: 10, y: 20 },
      pointerStart: { x: 10, y: 20 },
      latest: null,
      startedFromSelectionBounds: true,
      clickTarget: 'rect-2b'
    })

    expect(mocks.resolveAtClientPos).not.toHaveBeenCalled()
    expect(mocks.selectElements).toHaveBeenCalledWith(['rect-2b'])
    expect(mocks.getElementIdAtClientPos).not.toHaveBeenCalled()
  })

  it('does not normalize ancestor Groups after the final child position', () => {
    const drag = beginMove()

    drag.update(20, 30)
    drag.end(20, 30)
    expect(mocks.commit).toHaveBeenCalledOnce()
    expect(mocks.normalizeGroupGeometryForElements).not.toHaveBeenCalled()
  })

  it('consumes a selected hover without re-picking, projecting bounds or reading positions on press', () => {
    const input = { ...startSnapshot, hoveredElementId: 'selected' }
    const state = moveElementsSession.onStart(input as never)

    expect(state).toBeTruthy()
    expect(mocks.getElementClientBounds).not.toHaveBeenCalled()
    expect(mocks.resolveAtClientPos).not.toHaveBeenCalled()
    expect(mocks.origins).not.toHaveBeenCalled()
    expect(mocks.getMousePosInWorkspace).not.toHaveBeenCalled()
    expect(mocks.selectElements).not.toHaveBeenCalled()
  })

  it('selects an admitted new target without walking the previous selection or resolving it again', () => {
    const state = moveElementsSession.onStart({
      ...startSnapshot,
      hoveredElementId: 'new'
    } as never)

    expect(state).toBeTruthy()
    expect(mocks.selectElements).toHaveBeenCalledExactlyOnceWith(['new'], {
      undoable: false
    })
    expect(mocks.getElementClientBounds).not.toHaveBeenCalled()
    expect(mocks.resolveAtClientPos).not.toHaveBeenCalled()
    expect(mocks.origins).not.toHaveBeenCalled()
  })

  function beginMove() {
    mocks.getMousePosInWorkspace.mockImplementation((point) => point)
    const state = moveElementsSession.onStart({
      ...startSnapshot,
      hoveredElementId: 'selected'
    } as never)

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

  it('reuses the admitted IDs and numeric preview buffers through repeated movement', () => {
    const drag = beginMove()

    drag.update(12, 25)
    drag.update(15, 28)
    const first = mocks.captureBatch.mock.calls[0][0],
      next = mocks.captureBatch.mock.calls[1][0]

    expect(first.elementIds).toEqual(['selected'])
    expect(next.elementIds).toBe(first.elementIds)
    expect(next.fields[0].values).toBe(first.fields[0].values)
    expect(next.fields[1].values).toBe(first.fields[1].values)
    expect(next.fields[0].offset).toMatchObject({ from: 2, to: 5 })
    expect(next.fields[1].offset).toMatchObject({ from: 5, to: 8 })
    expect(next.fields[0].offset.origins).toBe(first.fields[0].offset.origins)
    expect(mocks.origins).toHaveBeenCalledOnce()
    const reads = mocks.getMousePosInWorkspace.mock.calls.length

    drag.end(15, 28)
    expect(mocks.getMousePosInWorkspace).toHaveBeenCalledTimes(reads)
  })

  it('resolves unlocked targets once and previews only changed axes before writing the net displacement', () => {
    mocks.getSelectedIds.mockReturnValue(['selected', 'locked'])
    mocks.isElementLocked.mockImplementation((id) => id === 'locked')
    const drag = beginMove()

    drag.update(15, 28)
    drag.update(15, 28)
    drag.update(15, 24)
    expect(mocks.origins.mock.calls).toEqual([[['selected']]])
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
    'restores the editable pose on %s without sampling a second baseline',
    (reason) => {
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
        { elementId: 'selected', values: { x: 30 } }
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
